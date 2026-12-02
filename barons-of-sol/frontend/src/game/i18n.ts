// Two languages, one dictionary. The board's proper nouns stay as the map
// spells them (Credits, Fusion pellets, The Syndicate); everything the
// phone adds around them is translated.

export type Lang = "en" | "ar";

type Dict = Record<string, string>;

const en: Dict = {
  "app.title": "Barons of Sol",
  "app.tagline": "Solar-system property trading, pass and play",

  "setup.title": "New game",
  "setup.subtitle": "Pass and play on this phone. No server, no account.",
  "setup.players": "Seats",
  "setup.name": "Seat {n}",
  "setup.start": "Start game",
  "setup.resume": "Resume game",
  "setup.resumeMeta": "{name} · {credits} Credits",
  "setup.rules": "1986 rules · 2–6 players",
  "setup.offline": "Works offline. The whole game stays on this device.",
  "setup.install": "Install on phone",
  "setup.how": "Roll two dice, fly the pips, buy deeds, charge rent, and keep at least two pellets in the tank.",

  "hud.credits": "Credits",
  "hud.pellets": "Pellets",
  "hud.stations": "Stations",
  "hud.turn": "Turn {n}",
  "hud.tank": "Tank {fuel}/{max}",
  "hud.controls": "Game controls",

  "phase.pre_roll": "Ready to roll",
  "phase.post_roll": "Landing resolved",
  "phase.choose_move": "Choose a lane",
  "phase.buy": "Deed on offer",
  "phase.takeover": "Takeover offer",
  "phase.debt": "Debt due",
  "phase.stranded": "Ship stranded",
  "phase.solar_flare": "Solar flare",
  "phase.game_over": "Game over",

  "btn.roll": "Roll dice",
  "btn.endTurn": "End turn",
  "btn.refuel": "Refuel",
  "btn.stations": "Stations",
  "btn.place": "Place station",
  "btn.deeds": "Deeds",
  "btn.log": "Log",
  "btn.map": "Map",
  "btn.players": "Table",
  "btn.close": "Close",
  "btn.menu": "Menu",
  "btn.buy": "Buy · {price}",
  "btn.decline": "Decline",
  "btn.takeover": "Take over · {price}",
  "btn.payRent": "Pay rent instead",
  "btn.sell": "Sell · +{price}",
  "btn.fill": "Fill",
  "btn.loseShip": "Lose the ship",
  "btn.continue": "Continue",
  "btn.newGame": "New game",
  "btn.install": "Install",
  "btn.back": "Back",
  "btn.add": "+{n}",

  "space.empty": "Held by The Syndicate",
  "space.yours": "Your deed",
  "space.owned": "{name}'s deed",
  "label.price": "Price",
  "label.rent": "Rent",
  "label.pellets": "Pellets",
  "space.unowned": "Unowned",
  "map.backToShip": "Back to my ship",
  "space.price": "Price {price}",
  "space.rent": "Rent {rent}",
  "space.fuel": "Pellets {price} each",
  "space.fuelFree": "Pellets free here",
  "space.noFuel": "No pellets sold here",
  "space.station": "Fuel station built",
  "space.bare": "No fuel station",
  "space.here": "You are here",
  "space.start": "Earth · start",
  "space.pass": "Pass Earth +{amount}",
  "space.land": "Land on Earth +{amount}",
  "space.bonus": "Bonus +{amount}",
  "space.freeStation": "Free fuel station",
  "space.arrival": "Needs {n} pellets aboard",
  "space.tap": "Tap for the deed card",
  "space.lane": "Open flight lane — no deed and no pellets.",
  "space.lab": "Research lab — a deed that sells no pellets.",
  "space.dock": "Space dock — sells Fusion pellets.",
  "space.well": "Gravity well — the ship is pulled along.",
  "space.rentTable": "Rent by deeds held",
  "space.fuelTable": "Pellet price by deeds held",

  "dice.aria": "Roll two dice",
  "dice.result": "Rolled {a} + {b}",

  "decide.move.title": "Two ways to fly",
  "decide.move.body": "{distance} pips. Pick a landing.",
  "decide.buy.body": "{name} is unowned. Buy it for {price} Credits?",
  "decide.takeover.body": "Low tank on {owner}'s {name}. Take the deed for {price} instead of rent?",
  "decide.debt.title": "A rent you cannot pay",
  "decide.debt.body": "{amount} Credits owed to {creditor} for {name}.",
  "decide.debt.hint": "Sell unplaced fuel stations first, then deeds.",
  "decide.debt.bankrupt": "Declare bankruptcy",
  "decide.debt.nothing": "Nothing left to sell to The Syndicate.",
  "decide.stranded.title": "No pellets, no way out",
  "decide.stranded.body": "Under {min} pellets on {name}, and this space cannot sell enough. The ship is lost.",
  "decide.flare.title": "Doubles",
  "decide.flare.body": "The ship stays put. This build does not carry the Solar Flare deck, so no card is drawn.",
  "decide.flare.note": "No move, no bonus, no rent. The turn passes.",

  "refuel.title": "Fusion pellets",
  "refuel.price": "{price} Credits each",
  "refuel.free": "Free at your own station",
  "refuel.none": "This space sells no pellets.",
  "refuel.cost": "{count} pellets · {cost} Credits",
  "refuel.full": "Tank full",
  "refuel.maxHere": "You can add {n} here",
  "refuel.owner": "Paid to {name}",

  "stations.title": "Fuel stations",
  "stations.buy": "Buy a token · {price}",
  "stations.supply": "Supply {n}",
  "stations.onlyTrader": "Tokens are bought at a Trader Station.",
  "stations.placeTitle": "Place a token",
  "stations.placeEmpty": "You own no bare planet or moon.",
  "stations.sellToken": "Sell a token · +{price}",
  "stations.atTrader": "At a Trader Station you can also sell tokens.",
  "stations.unplaced": "{n} unplaced",

  "deeds.title": "Deeds",
  "deeds.empty": "Nobody owns a deed yet.",
  "deeds.count": "{n} of {total}",
  "deeds.sellable": "Sell back",
  "deeds.group": "{name}",

  "players.title": "The table",
  "players.out": "Out",
  "players.deeds": "{n} deeds",
  "players.here": "at {name}",
  "players.turn": "To play",
  "players.you": "Turn now",

  "log.title": "Flight log",
  "log.empty": "Nothing has happened yet.",

  "over.title": "{name} wins",
  "over.body": "Every other seat is out of the game.",
  "over.again": "Play again",
  "over.final": "{credits} Credits · {deeds} deeds",

  "menu.title": "Menu",
  "menu.language": "Language",
  "menu.install": "Install on phone",
  "menu.installHint": "Use your browser's “Add to Home Screen”.",
  "menu.newGame": "New game",
  "menu.newGameConfirm": "Start over? The saved game is lost.",
  "menu.about": "About this build",
  "menu.aboutBody": "Rules run on the phone. Saves stay in this browser.",

  "menu.rules": "How to play",
  "rules.p1": "Roll two dice and fly that many spaces. Leaving a planet or moon burns one pellet per pip.",
  "rules.p2": "An unowned deed is offered when you land. Someone else's deed charges rent.",
  "rules.p3": "Earth pays 1,000 for a landing and 500 for passing. Trader Stations pay a bonus.",
  "rules.p4": "Fuel stations are bought at a Trader Station. Pellets are free on your own deed, and a visitor pays your tier.",
  "rules.p5": "Under 2 pellets on a body you must refuel or lose the ship. Under 12 on someone's bare planet you may take the deed instead of rent.",
  "rules.p6": "Doubles stop the turn: the ship stays put. This build draws no Solar Flare card.",
  "rules.p7": "A rent you cannot pay: sell tokens, then deeds. Still short, bankruptcy hands what is left to the creditor.",

  "map.title": "Orbit chart",
  "map.subtitle": "Tap the ring to read any space.",
  "map.aria": "Orbit chart of the route. Tap to inspect a space.",
  "map.tap": "Tap the ring",
  "map.legend": "Groups",
  "dice.ready": "ready",
  "turn.pass": "Pass the phone to {name}",

  "kind.body": "Planet or moon",
  "kind.dock": "Space dock",
  "kind.lab": "Research lab",
  "kind.station": "Trader station",
  "kind.space": "Open lane",
  "kind.well_orbit": "Gravity well",
  "kind.well_pull": "Gravity well",

  "ev.game_started": "{name} starts at Earth.",
  "ev.moved": "{name} flew to {node}.",
  "ev.stayed": "{name} could not leave {node}.",
  "ev.passed_earth": "{name} passed Earth and collected {amount}.",
  "ev.landed_earth": "{name} landed on Earth and collected {amount}.",
  "ev.station_bonus": "{name} collected {amount} at {node}.",
  "ev.station_unavailable": "{node} had no fuel station left to give.",
  "ev.buy_offer": "{node} is for sale at {amount}.",
  "ev.bought": "{name} bought {node} for {amount}.",
  "ev.declined_buy": "{name} passed on {node}.",
  "ev.rent_paid": "{name} paid {amount} rent to {other}.",
  "ev.debt": "{name} owes {amount} to {other}.",
  "ev.debt_paid": "{name} settled the debt with {other}.",
  "ev.takeover_offer": "{other} must sell {node} for {amount}.",
  "ev.takeover": "{name} took over {node} from {other}.",
  "ev.declined_takeover": "{name} chose rent over the takeover.",
  "ev.refueled": "{name} bought {amount} pellets.",
  "ev.bought_stations": "{name} bought {amount} fuel stations.",
  "ev.placed_station": "{name} placed a station on {node}.",
  "ev.sold_tokens": "{name} sold {amount} fuel stations.",
  "ev.sold_deed": "{name} sold {node} back for {amount}.",
  "ev.bankrupt": "{name} went bankrupt.",
  "ev.eliminated": "{name} lost the ship.",
  "ev.solar_flare": "{name} rolled doubles.",
  "ev.solar_flare_acknowledged": "The Solar Flare passed without a move.",
  "ev.turn_ended": "Turn passes to {other}.",
  "ev.game_over": "{name} wins.",

  "toast.error": "That move is not allowed here.",
  "toast.noInstall": "Open the browser menu to install this game.",
};

const ar: Dict = {
  "app.title": "بارونات الشمس",
  "app.tagline": "تجارة أملاك في المنظومة الشمسية، لعب بتمرير الهاتف",

  "setup.title": "لعبة جديدة",
  "setup.subtitle": "تمرير الهاتف بين اللاعبين. بلا سيرفر وبلا حساب.",
  "setup.players": "المقاعد",
  "setup.name": "المقعد {n}",
  "setup.start": "ابدأ اللعبة",
  "setup.resume": "استكمال اللعبة",
  "setup.resumeMeta": "{name} · {credits} كريدت",
  "setup.rules": "قواعد 1986 · من 2 إلى 6 لاعبين",
  "setup.offline": "تعمل دون إنترنت. اللعبة كلها على هذا الجهاز.",
  "setup.install": "ثبّت على الهاتف",
  "setup.how": "ارمِ الزهرين، طِر بعدد النقاط، اشترِ الصكوك، حصّل الإيجار، وأبقِ وقودًا لا يقل عن وحدتين في الخزان.",

  "hud.credits": "كريدت",
  "hud.pellets": "وقود",
  "hud.stations": "محطات",
  "hud.turn": "الدور {n}",
  "hud.tank": "الخزان {fuel}/{max}",
  "hud.controls": "أدوات اللعبة",

  "phase.pre_roll": "جاهز للرمي",
  "phase.post_roll": "بعد الهبوط",
  "phase.choose_move": "اختر المسار",
  "phase.buy": "صك معروض",
  "phase.takeover": "عرض استحواذ",
  "phase.debt": "دين مستحق",
  "phase.stranded": "السفينة عالقة",
  "phase.solar_flare": "توهج شمسي",
  "phase.game_over": "انتهت اللعبة",

  "btn.roll": "ارمِ الزهر",
  "btn.endTurn": "أنهِ الدور",
  "btn.refuel": "وقود",
  "btn.stations": "المحطات",
  "btn.place": "ضع محطة",
  "btn.deeds": "الصكوك",
  "btn.log": "السجل",
  "btn.map": "الخريطة",
  "btn.players": "الطاولة",
  "btn.close": "إغلاق",
  "btn.menu": "القائمة",
  "btn.buy": "اشترِ · {price}",
  "btn.decline": "رفض",
  "btn.takeover": "استحوذ · {price}",
  "btn.payRent": "ادفع الإيجار بدلًا من ذلك",
  "btn.sell": "بِع · +{price}",
  "btn.fill": "املأ",
  "btn.loseShip": "اخسر السفينة",
  "btn.continue": "متابعة",
  "btn.newGame": "لعبة جديدة",
  "btn.install": "تثبيت",
  "btn.back": "رجوع",
  "btn.add": "+{n}",

  "space.empty": "بيد نقابة الشمس",
  "space.yours": "صكك",
  "space.owned": "صك {name}",
  "label.price": "السعر",
  "label.rent": "الإيجار",
  "label.pellets": "الوقود",
  "space.unowned": "بلا مالك",
  "map.backToShip": "رجوع إلى سفينتي",
  "space.price": "السعر {price}",
  "space.rent": "الإيجار {rent}",
  "space.fuel": "الوقود {price} للوحدة",
  "space.fuelFree": "الوقود مجاني هنا",
  "space.noFuel": "لا يُباع الوقود هنا",
  "space.station": "محطة وقود مبنية",
  "space.bare": "بلا محطة وقود",
  "space.here": "أنت هنا",
  "space.start": "الأرض · البداية",
  "space.pass": "عبور الأرض +{amount}",
  "space.land": "الهبوط على الأرض +{amount}",
  "space.bonus": "مكافأة +{amount}",
  "space.freeStation": "محطة وقود مجانية",
  "space.arrival": "يتطلب {n} وقود على متن السفينة",
  "space.tap": "اضغط لعرض بطاقة الصك",
  "space.lane": "مسار طيران مفتوح — بلا صك وبلا وقود.",
  "space.lab": "مختبر أبحاث — صك لا يبيع الوقود.",
  "space.dock": "رصيف فضائي — يبيع وقود الاندماج.",
  "space.well": "بئر جاذبية — السفينة تُسحب معه.",
  "space.rentTable": "الإيجار حسب عدد الصكوك",
  "space.fuelTable": "سعر الوقود حسب عدد الصكوك",

  "dice.aria": "ارمِ زهري النرد",
  "dice.result": "النتيجة {a} + {b}",

  "decide.move.title": "مساران للطيران",
  "decide.move.body": "{distance} نقاط. اختر وجهة الهبوط.",
  "decide.buy.body": "{name} بلا مالك. تشتريها بـ {price} كريدت؟",
  "decide.takeover.body": "خزان منخفض على {name} المملوكة لـ {owner}. تستحوذ على الصك بـ {price} بدل الإيجار؟",
  "decide.debt.title": "إيجار لا تستطيع دفعه",
  "decide.debt.body": "مطلوب {amount} كريدت لـ {creditor} عن {name}.",
  "decide.debt.hint": "بِع المحطات غير الموضوعة أولًا، ثم الصكوك.",
  "decide.debt.bankrupt": "أعلن الإفلاس",
  "decide.debt.nothing": "لا يوجد ما يُباع لنقابة الشمس.",
  "decide.stranded.title": "لا وقود ولا مخرج",
  "decide.stranded.body": "أقل من {min} وقود على {name}، وهذا المكان لا يبيع ما يكفي. السفينة تُفقد.",
  "decide.flare.title": "زهر متكرر",
  "decide.flare.body": "السفينة تبقى مكانها. هذه النسخة لا تحمل أوراق التوهج الشمسي، فلا تُسحب ورقة.",
  "decide.flare.note": "بلا حركة وبلا مكافأة وبلا إيجار. ينتقل الدور.",

  "refuel.title": "وقود الاندماج",
  "refuel.price": "{price} كريدت للوحدة",
  "refuel.free": "مجاني في محطتك",
  "refuel.none": "هذا المكان لا يبيع الوقود.",
  "refuel.cost": "{count} وقود · {cost} كريدت",
  "refuel.full": "الخزان ممتلئ",
  "refuel.maxHere": "يمكنك إضافة {n} هنا",
  "refuel.owner": "يُدفع إلى {name}",

  "stations.title": "محطات الوقود",
  "stations.buy": "اشترِ رمزًا · {price}",
  "stations.supply": "المتوفر {n}",
  "stations.onlyTrader": "تُشترى الرموز في محطة تجار.",
  "stations.placeTitle": "ضع رمزًا",
  "stations.placeEmpty": "لا تملك كوكبًا أو قمرًا بلا محطة.",
  "stations.sellToken": "بِع رمزًا · +{price}",
  "stations.atTrader": "في محطة التجار يمكنك بيع الرموز أيضًا.",
  "stations.unplaced": "{n} غير موضوعة",

  "deeds.title": "الصكوك",
  "deeds.empty": "لا أحد يملك صكًا بعد.",
  "deeds.count": "{n} من {total}",
  "deeds.sellable": "بِعها للنقابة",
  "deeds.group": "{name}",

  "players.title": "الطاولة",
  "players.out": "خارج اللعبة",
  "players.deeds": "{n} صكوك",
  "players.here": "في {name}",
  "players.turn": "صاحب الدور",
  "players.you": "دوره الآن",

  "log.title": "سجل الرحلة",
  "log.empty": "لم يحدث شيء بعد.",

  "over.title": "يفوز {name}",
  "over.body": "خرج كل المقاعد الأخرى من اللعبة.",
  "over.again": "العب مرة أخرى",
  "over.final": "{credits} كريدت · {deeds} صكوك",

  "menu.title": "القائمة",
  "menu.language": "اللغة",
  "menu.install": "ثبّت على الهاتف",
  "menu.installHint": "استخدم «إضافة إلى الشاشة الرئيسية» من قائمة المتصفح.",
  "menu.newGame": "لعبة جديدة",
  "menu.newGameConfirm": "البدء من جديد؟ ستُفقد اللعبة المحفوظة.",
  "menu.about": "عن هذه النسخة",
  "menu.aboutBody": "القواعد تعمل على الهاتف، والحفظ يبقى في هذا المتصفح.",

  "menu.rules": "كيف تلعب",
  "rules.p1": "ارمِ الزهرين وطِر بعدد النقاط. مغادرة كوكب أو قمر تحرق وحدة وقود لكل نقطة.",
  "rules.p2": "الصك بلا مالك يُعرض عند الهبوط، وصك غيرك يفرض إيجارًا.",
  "rules.p3": "الأرض تدفع 1,000 عند الهبوط و500 عند العبور، ومحطات التجار تدفع مكافأة.",
  "rules.p4": "تُشترى محطات الوقود في محطة تجار. الوقود مجاني في صكك، والزائر يدفع فئتك.",
  "rules.p5": "أقل من وحدتين وقود على كوكب يعني التزود أو فقدان السفينة، وأقل من 12 على كوكب مملوك بلا محطة يتيح الاستحواذ بدل الإيجار.",
  "rules.p6": "الزهر المتكرر يوقف الدور: السفينة تبقى. هذه النسخة لا تسحب ورقة توهج شمسي.",
  "rules.p7": "إيجار لا تستطيع دفعه: بِع الرموز ثم الصكوك، وإن لم يكفِ فالإفلاس يمنح ما تبقى للدائن.",

  "map.title": "خريطة المدار",
  "map.subtitle": "اضغط على الحلقة لعرض أي موقع.",
  "map.aria": "خريطة مدارية للمسار. اضغط لفحص أي موقع.",
  "map.tap": "اضغط على الحلقة",
  "map.legend": "المجموعات",
  "dice.ready": "جاهز",
  "turn.pass": "مرّر الهاتف إلى {name}",

  "kind.body": "كوكب أو قمر",
  "kind.dock": "رصيف فضائي",
  "kind.lab": "مختبر أبحاث",
  "kind.station": "محطة تجار",
  "kind.space": "مسار مفتوح",
  "kind.well_orbit": "بئر جاذبية",
  "kind.well_pull": "بئر جاذبية",

  "ev.game_started": "{name} يبدأ من الأرض.",
  "ev.moved": "{name} طار إلى {node}.",
  "ev.stayed": "{name} لم يستطع مغادرة {node}.",
  "ev.passed_earth": "{name} عبر الأرض وحصل على {amount}.",
  "ev.landed_earth": "{name} هبط على الأرض وحصل على {amount}.",
  "ev.station_bonus": "{name} حصل على {amount} في {node}.",
  "ev.station_unavailable": "لم يتبقَّ في {node} رمز محطة لتقديمه.",
  "ev.buy_offer": "{node} معروضة بـ {amount}.",
  "ev.bought": "{name} اشترى {node} بـ {amount}.",
  "ev.declined_buy": "{name} رفض {node}.",
  "ev.rent_paid": "{name} دفع {amount} إيجارًا لـ {other}.",
  "ev.debt": "{name} مدين لـ {other} بمبلغ {amount}.",
  "ev.debt_paid": "{name} سدّد الدين لـ {other}.",
  "ev.takeover_offer": "على {other} بيع {node} بـ {amount}.",
  "ev.takeover": "{name} استحوذ على {node} من {other}.",
  "ev.declined_takeover": "{name} اختار الإيجار بدل الاستحواذ.",
  "ev.refueled": "{name} اشترى {amount} وقود.",
  "ev.bought_stations": "{name} اشترى {amount} محطة وقود.",
  "ev.placed_station": "{name} وضع محطة على {node}.",
  "ev.sold_tokens": "{name} باع {amount} محطة وقود.",
  "ev.sold_deed": "{name} باع {node} مقابل {amount}.",
  "ev.bankrupt": "{name} أعلن الإفلاس.",
  "ev.eliminated": "{name} فقد السفينة.",
  "ev.solar_flare": "{name} رمى زهرًا متكررًا.",
  "ev.solar_flare_acknowledged": "مرّ التوهج الشمسي بلا حركة.",
  "ev.turn_ended": "ينتقل الدور إلى {other}.",
  "ev.game_over": "{name} يفوز.",

  "toast.error": "هذه الحركة غير مسموحة هنا.",
  "toast.noInstall": "افتح قائمة المتصفح لتثبيت اللعبة.",
};

const DICTS: Record<Lang, Dict> = { en, ar };

export function translate(
  lang: Lang,
  key: string,
  params: Record<string, string | number> = {},
): string {
  const template = DICTS[lang][key] ?? DICTS.en[key] ?? key;
  return template.replace(/\{(\w+)\}/g, (_, name: string) =>
    params[name] === undefined ? `{${name}}` : String(params[name]),
  );
}

export function detectLang(): Lang {
  try {
    const stored = localStorage.getItem("barons-of-sol/lang");
    if (stored === "en" || stored === "ar") return stored;
  } catch {
    // Storage may be blocked; fall through to the browser language.
  }
  try {
    if (typeof navigator !== "undefined" && navigator.language.toLowerCase().startsWith("ar")) {
      return "ar";
    }
  } catch {
    // Ignore.
  }
  return "en";
}

export function rememberLang(lang: Lang): void {
  try {
    localStorage.setItem("barons-of-sol/lang", lang);
  } catch {
    // Nothing to do.
  }
}

export function formatNumber(value: number, lang: Lang): string {
  try {
    // Latin digits in both languages: the board's prices are Latin in the
    // source data, and mixed numerals read badly on a small screen.
    return new Intl.NumberFormat(lang === "ar" ? "ar-EG-u-nu-latn" : "en-US", {
      useGrouping: true,
      maximumFractionDigits: 0,
    }).format(value);
  } catch {
    return String(value);
  }
}
