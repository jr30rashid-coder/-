# ---- OFM Mobile R8 keep rules (v2.9.9) ----

-keepattributes Signature
-keepattributes *Annotation*
-keepattributes InnerClasses,EnclosingMethod
-keepattributes SourceFile,LineNumberTable

# Networking stack (OkHttp / Okio) is reflection-free, only keep public API names
-dontwarn okhttp3.**
-dontwarn okio.**
-dontwarn org.conscrypt.**
-dontwarn org.bouncycastle.**
-dontwarn org.openjsse.**

# Android entry points & ViewModel (instantiated by the framework)
-keep class io.ebonyvinyl.ofm.mobile.MainActivity { *; }
-keep class io.ebonyvinyl.ofm.mobile.ui.OfmViewModel { *; }

# Serializable-ish data models read/written as JSON by name
-keep class io.ebonyvinyl.ofm.mobile.model.** { *; }

# Compose runtime metadata used by the compiler-generated code
-keep class androidx.compose.runtime.** { *; }
-dontwarn androidx.compose.**

# Keep @Composable method signatures stable for the Compose compiler tooling
-keepclassmembers class * {
    @androidx.compose.runtime.Composable <methods>;
}

# Keystore vault reflects only on framework classes (android.security.keystore.*),
# so no app-side reflection keep rules are required.
