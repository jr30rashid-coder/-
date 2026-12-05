package io.ebonyvinyl.ofm.mobile.engine

import okhttp3.Interceptor
import okhttp3.Request
import okhttp3.Response

/**
 * Redirect guard for every upstream provider call.
 *
 * OkHttp follows redirects automatically, but it only drops the `Authorization` header when the
 * host changes. Providers configured by the user send credentials in *custom* headers
 * (`x-api-key`, `Api-Key`, `x-auth-key`, `X-Authorization`, `X-DeepAI-Code-Machine`, …), which
 * OkHttp would happily forward to a different host named by a `Location` header.
 *
 * Auto-following is therefore disabled in [OfmTransportEngine.buildClient] and replaced by this
 * interceptor, which follows redirects itself and strips every credential-bearing header as soon
 * as the target host differs from the host that was called originally.
 */
internal class CrossHostRedirectGuard : Interceptor {

    override fun intercept(chain: Interceptor.Chain): Response {
        var request = chain.request()
        var response = chain.proceed(request)
        var hops = 0

        while (hops < MAX_REDIRECTS && response.isRedirect) {
            val status = response.code
            val location = response.header("Location")
            val nextUrl = if (location.isNullOrBlank()) null else request.url.resolve(location)
            if (nextUrl == null || nextUrl.scheme !in ALLOWED_SCHEMES) {
                break
            }
            response.close()

            // Origin = scheme + host + port. A different port on the same host is a different
            // origin too (e.g. localhost:8080 redirecting to localhost:9090).
            val sameOrigin = nextUrl.scheme.equals(request.url.scheme, ignoreCase = true) &&
                nextUrl.host.equals(request.url.host, ignoreCase = true) &&
                nextUrl.port == request.url.port

            val builder = request.newBuilder().url(nextUrl)
            if (!sameOrigin) {
                SENSITIVE_HEADERS.forEach(builder::removeHeader)
            }
            // 301/302/303 downgrade the method to GET and drop the body; body headers go with it.
            if (status == 301 || status == 302 || status == 303) {
                if (request.method != "GET" && request.method != "HEAD") {
                    builder.method("GET", null)
                    builder.removeHeader("Content-Type")
                    builder.removeHeader("Content-Length")
                    builder.removeHeader("Transfer-Encoding")
                }
            }
            request = builder.build()
            response = chain.proceed(request)
            hops += 1
        }
        return response
    }

    companion object {
        const val MAX_REDIRECTS = 8

        /** Never forwarded to a different host, and never replayed after a method downgrade. */
        val SENSITIVE_HEADERS = listOf(
            "Authorization",
            "Proxy-Authorization",
            "x-api-key",
            "Api-Key",
            "api-key",
            "x-auth-key",
            "X-Authorization",
            "X-DeepAI-Code-Machine",
            "X-DeepAI-Code-Theos",
            "Cookie",
            "x-goog-api-key",
            "anthropic-dangerous-direct-browser-access"
        )

        private val ALLOWED_SCHEMES = setOf("http", "https")
    }
}
