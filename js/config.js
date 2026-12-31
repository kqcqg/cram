let ONE_MINUTE_TIME = 60000;
let ONE_HOUR_TIME = 3600000;
let ONE_DAY_TIME = 24 * ONE_HOUR_TIME;
let MAX_WAIT_TIME = 1536 * ONE_HOUR_TIME;
let FIRST_TIME_SPLIT = 64;
let ACTIVE_CARD_LIMIT = 3;

let DECK_STORE_KEY = "saved_deck_list";
let DECK_TIME_KEY = "saved_deck_time";
let SYNC_TIME_KEY = "saved_sync_time";
let THEME_STORE_KEY = "saved_theme_mode";
let CLOUD_SITE_URL = "https://wzjhbvdkadslygeqegto.supabase.co";
let CLOUD_SITE_KEY = "sb_publishable_Q_KJRaWl5D44WffF4CBeZA_6Y-K5-Um";
let CLOUD_TABLE_NAME = "user_deck_data";
let DATE_TEXT_RULES = {
  month: "short",
  day: "numeric",
  hour: "numeric",
  minute: "2-digit",
};
let MATH_DRAW_RULES = {
  delimiters: [
    { left: "$$", right: "$$", display: true },
    { left: "$", right: "$", display: false },
  ],
  throwOnError: false,
};
