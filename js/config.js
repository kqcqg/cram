let ONE_MINUTE_TIME = 60000;
let ONE_HOUR_TIME = 3600000;
let ONE_DAY_TIME = 24 * ONE_HOUR_TIME;
let MAX_WAIT_TIME = 1536 * ONE_HOUR_TIME;
let FIRST_TIME_SPLIT = 64;
let ACTIVE_CARD_LIMIT = 3;

let DECK_STORE_KEY = "saved_deck_list";
let THEME_STORE_KEY = "saved_theme_mode";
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
