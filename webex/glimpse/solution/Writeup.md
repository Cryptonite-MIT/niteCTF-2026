## Glimpse 

Blind PP -> DOM XSS -> RCE challenge i made for NiteCTF 2026

## Recon

- `/api/info` lists the stack (`pug@3.0.3`, `puppeteer`), the three blocked keys
  (`__proto__`, `constructor`, `prototype`),  
  `POST /admin/publish` (curator bot only, deep-merges into the Pug renderer config has a nested `card` object).
- `/js/profile.js` reveals that `deepMerge` plus an `innerHTML` sink fed by `theme.badgeName`.
- Registering `toString` returns a "lives in the dictionary" message, and `/profile/toString` returns 500 instead of 404. Both say the user store is a plain `{}`where inherited members resolve as keys.

## step 1 : server pollution to become curator

`/theme` merges query params into the logged  user's `theme` object, and both the
parser and the merge only blocklist the three key names. The bypass is a native member:
`"toString" in theme` is true, so the merge recurses into `Object.prototype.toString` and
hangs properties on it.

```
GET /theme?toString.password=sekrit&toString.isAdmin=1
```

## step  2: client pollution to XSS in the bot

`profile.js` merges the URL fragment (`#theme={...}`) into the theme with the same
blocklist, then does `stickers[theme.badgeName].html` into `innerHTML`. Same native-member
trick, but `toString` was turned into an own key during Hop 1, so use `valueOf` instead
(it is still purely inherited). Setting `badgeName: "valueOf"` and `valueOf.html` to an
`<img onerror=...>` runs JavaScript in the bot's page. The `deploy` cookie is HttpOnly,
so instead of stealing it the payload just makes a same-origin `fetch` that carries it.

## step 3: bot to Pug AST injection

The `onerror` fetch posts to `/admin/publish`. The top-level filter is dodged by nesting
`constructor.prototype` under the allowed `card` key, which reaches `Object.prototype`.
Setting `Object.prototype.block` to a Text AST node with a crafted `line` gives code
execution when the worker re-renders the template.

```json
{ "card": { "constructor": { "prototype": { "block": {
  "type": "Text",
  "line": "1; pug_html+=global.process.mainModule.constructor._load(\"child_process\").execSync(\"cat /flag\").toString();//",
  "val": "x"
}}}}}
```

the worker renders every few seconds and publishes to `/feed`, so render errors and command output both surface there. Poll `/feed` and the get the flag.

Detailed writeup and methodology on blog soon
