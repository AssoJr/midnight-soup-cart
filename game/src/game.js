"use strict";
/* Midnight Soup Cart — a roguelike deckbuilder.
   You push the last soup cart through a haunted night market.
   Cards you hold SIMMER: unplayed cards stay in hand and grow +2
   stronger each turn (steam pips), but a card left to simmer a
   third turn boils over and is lost. Serve the hungry spirits,
   dodge the Food Critic, and face the Health Inspector at dawn.
   One file, no network, no assets: DOM cards, inline SVG art,
   WebAudio blips. ?seed=<n> shares a run, ?shot=1..4 stages the
   screenshot states. */

/* ============================== utils ============================== */
const $ = (s, r) => (r || document).querySelector(s);
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const sleep = ms => new Promise(r => setTimeout(r, ms));
function mulberry32(a) {
  return function () {
    a |= 0; a = (a + 0x6D2B79F5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
let rng = mulberry32(1);
const ri = (a, b) => a + Math.floor(rng() * (b - a + 1));
const pick = arr => arr[Math.floor(rng() * arr.length)];
function shuffle(arr) {
  for (let i = arr.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    [arr[i], arr[j]] = [arr[j], arr[i]];
  }
  return arr;
}
const esc = s => String(s).replace(/[&<>"]/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]));

/* ============================== sound ============================== */
let audioCtx = null, muted = false;
function blip(freq, dur, type, vol) {
  if (muted) return;
  try {
    audioCtx = audioCtx || new (window.AudioContext || window.webkitAudioContext)();
    const o = audioCtx.createOscillator(), g = audioCtx.createGain();
    o.type = type || "sine"; o.frequency.value = freq;
    g.gain.setValueAtTime(vol || 0.08, audioCtx.currentTime);
    g.gain.exponentialRampToValueAtTime(0.001, audioCtx.currentTime + (dur || 0.14));
    o.connect(g).connect(audioCtx.destination);
    o.start(); o.stop(audioCtx.currentTime + (dur || 0.14));
  } catch (e) { /* no audio, no problem */ }
}
const sfx = {
  card: () => blip(660, 0.1, "triangle"),
  hit: () => { blip(180, 0.16, "square", 0.06); blip(90, 0.2, "sine", 0.1); },
  block: () => blip(320, 0.12, "triangle"),
  coin: () => { blip(1180, 0.09, "sine"); setTimeout(() => blip(1560, 0.12, "sine"), 70); },
  hurt: () => blip(140, 0.22, "sawtooth", 0.05),
  win: () => [523, 659, 784, 1046].forEach((f, i) => setTimeout(() => blip(f, 0.22, "triangle"), i * 110)),
  simmer: () => blip(440, 0.3, "sine", 0.04),
};

/* ============================== cards ==============================
   fx keys: dmg, hits, block, draw, energy, burn, seasoned (takes
   +50% damage), full (deals 25% less), heal, umami (strength),
   all (hits every enemy), exhaust. {d}/{b} in text are replaced
   with the live numbers, simmer bonus included. */
const CARDS = {
  ladle_whack:  { name: "Ladle Whack", cost: 1, type: "attack", icon: "🥄", fx: { dmg: 6 }, up: { dmg: 9 },
                  text: "Deal {d} damage. A classic." },
  pot_lid:      { name: "Pot Lid", cost: 1, type: "skill", icon: "🛡️", fx: { block: 5 }, up: { block: 8 },
                  text: "Gain {b} Steam (block)." },
  second_helping:{ name: "Second Helping", cost: 1, type: "skill", icon: "🍲", fx: { draw: 2 }, up: { draw: 3 },
                  text: "Draw {n} cards." },
  chili_oil:    { name: "Chili Oil Splash", cost: 1, type: "attack", icon: "🌶️", fx: { dmg: 4, burn: 3 }, up: { dmg: 6, burn: 4 },
                  text: "Deal {d} damage. Apply {burn} Burn." },
  noodle_whip:  { name: "Noodle Whip", cost: 1, type: "attack", icon: "🍜", fx: { dmg: 7 }, up: { dmg: 10 },
                  text: "Deal {d} damage. If it simmered, draw 1.", simmerDraw: true },
  dumpling_barrage:{ name: "Dumpling Barrage", cost: 1, type: "attack", icon: "🥟", fx: { dmg: 3, hits: 3 }, up: { dmg: 4, hits: 3 },
                  text: "Deal {d} damage 3 times." },
  cleaver:      { name: "Grandma's Cleaver", cost: 2, type: "attack", icon: "🔪", fx: { dmg: 14 }, up: { dmg: 19 },
                  text: "Deal {d} damage. She'd approve." },
  pepper_storm: { name: "Pepper Storm", cost: 2, type: "attack", icon: "🫑", fx: { dmg: 8, burn: 2, all: true }, up: { dmg: 11, burn: 3, all: true },
                  text: "Deal {d} damage and {burn} Burn to ALL enemies." },
  broth_splash: { name: "Broth Splash", cost: 0, type: "attack", icon: "💦", fx: { dmg: 3, draw: 1 }, up: { dmg: 5, draw: 1 },
                  text: "Deal {d} damage. Draw 1." },
  ginger_kick:  { name: "Ginger Kick", cost: 1, type: "attack", icon: "🫚", fx: { dmg: 8, full: 2 }, up: { dmg: 11, full: 3 },
                  text: "Deal {d} damage. Apply {full} Full (deals 25% less)." },
  salt_rub:     { name: "Salt Rub", cost: 1, type: "attack", icon: "🧂", fx: { dmg: 5, seasoned: 2 }, up: { dmg: 7, seasoned: 3 },
                  text: "Deal {d} damage. Apply {seasoned} Seasoned (takes +50%)." },
  big_spoon:    { name: "The Big Spoon", cost: 0, type: "attack", icon: "🥄", fx: { dmg: 4 }, up: { dmg: 7 },
                  text: "Deal {d} damage. Zero ladles, all spoon." },
  wok_toss:     { name: "Wok Toss", cost: 1, type: "attack", icon: "🍳", fx: { dmg: 6, block: 4 }, up: { dmg: 8, block: 6 },
                  text: "Deal {d} damage. Gain {b} Steam." },
  golden_ladle: { name: "Golden Ladle", cost: 2, type: "attack", icon: "✨", fx: { dmg: 10, energy: 1 }, up: { dmg: 14, energy: 1 },
                  text: "Deal {d} damage. Gain 1 ladle." },
  midnight_special:{ name: "Midnight Special", cost: 2, type: "attack", icon: "🌙", fx: { dmg: 9, hits: 2, exhaust: true }, up: { dmg: 12, hits: 2, exhaust: true },
                  text: "Deal {d} damage twice. Exhaust." },
  fireworks_pepper:{ name: "Fireworks Pepper", cost: 3, type: "attack", icon: "🎆", fx: { dmg: 16, burn: 4, all: true, exhaust: true }, up: { dmg: 21, burn: 5, all: true, exhaust: true },
                  text: "Deal {d} damage and {burn} Burn to ALL. Exhaust." },
  knife_juggle: { name: "Knife Juggle", cost: 1, type: "attack", icon: "🤹", fx: { dmg: 4, hits: 2 }, up: { dmg: 5, hits: 2 },
                  text: "Deal {d} damage twice. Do not try at home." },
  soup_for_all: { name: "Soup for All", cost: 2, type: "attack", icon: "🍵", fx: { dmg: 6, heal: 4, all: true }, up: { dmg: 9, heal: 6, all: true },
                  text: "Deal {d} damage to ALL enemies. Heal {heal}." },
  stockpot_guard:{ name: "Stockpot Guard", cost: 1, type: "skill", icon: "🫕", fx: { block: 9 }, up: { block: 13 },
                  text: "Gain {b} Steam. Hide behind the pot." },
  steam_veil:   { name: "Steam Veil", cost: 1, type: "skill", icon: "♨️", fx: { block: 6, draw: 1 }, up: { block: 9, draw: 1 },
                  text: "Gain {b} Steam. Draw 1." },
  apron_up:     { name: "Apron Up", cost: 2, type: "skill", icon: "👩‍🍳", fx: { block: 14 }, up: { block: 19 },
                  text: "Gain {b} Steam. Look the part." },
  deep_breath:  { name: "Deep Breath", cost: 0, type: "skill", icon: "🌬️", fx: { energy: 1, exhaust: true }, up: { energy: 2, exhaust: true },
                  text: "Gain {energy} ladle(s). Exhaust." },
  recipe_notes: { name: "Recipe Notes", cost: 1, type: "skill", icon: "📖", fx: { draw: 3 }, up: { draw: 4 },
                  text: "Draw {n} cards. Grandma's handwriting." },
  taste_test:   { name: "Taste Test", cost: 1, type: "skill", icon: "👅", fx: { draw: 2, heal: 2 }, up: { draw: 2, heal: 5 },
                  text: "Draw 2 cards. Heal {heal}." },
  hot_towel:    { name: "Hot Towel", cost: 1, type: "skill", icon: "🧖", fx: { heal: 6, exhaust: true }, up: { heal: 10, exhaust: true },
                  text: "Heal {heal}. Exhaust. Spa day." },
  bone_broth:   { name: "Bone Broth", cost: 1, type: "skill", icon: "🦴", fx: { block: 5, heal: 3 }, up: { block: 8, heal: 5 },
                  text: "Gain {b} Steam. Heal {heal}." },
  second_wind:  { name: "Second Wind", cost: 0, type: "skill", icon: "💨", fx: { block: 4 }, up: { block: 7 },
                  text: "Gain {b} Steam." },
  tofu_wall:    { name: "Tofu Wall", cost: 1, type: "skill", icon: "🧱", fx: { block: 7 }, up: { block: 11 },
                  text: "Gain {b} Steam. Surprisingly sturdy." },
  herb_bundle:  { name: "Herb Bundle", cost: 1, type: "skill", icon: "🌿", fx: { seasoned: 2, all: true }, up: { seasoned: 3, all: true },
                  text: "Apply {seasoned} Seasoned to ALL enemies." },
  tea_ceremony: { name: "Tea Ceremony", cost: 1, type: "skill", icon: "🫖", fx: { heal: 7, exhaust: true }, up: { heal: 11, exhaust: true },
                  text: "Heal {heal}. Exhaust. Breathe." },
  umami_bomb:   { name: "Umami Bomb", cost: 1, type: "power", icon: "💥", fx: { umami: 2 }, up: { umami: 3 },
                  text: "Gain {umami} Umami. Your attacks deal +{umami} damage." },
  slow_cooker:  { name: "Slow Cooker", cost: 2, type: "power", icon: "⏳", fx: { power: "slow" }, up: { power: "slow", draw: 1 },
                  text: "Simmering cards gain +4 instead of +2." },
  pressure_lid: { name: "Pressure Lid", cost: 1, type: "power", icon: "🎩", fx: { power: "lid" }, up: { power: "lid", block: 4 },
                  text: "At the start of your turn, gain 3 Steam." },
  secret_spice: { name: "Secret Spice", cost: 1, type: "power", icon: "🧪", fx: { umami: 1, draw: 1 }, up: { umami: 2, draw: 1 },
                  text: "Gain {umami} Umami. Draw 1. Tell no one." },
};
const POOL = Object.keys(CARDS).filter(id => !["ladle_whack", "pot_lid", "second_helping"].includes(id));

/* ============================== keepsakes ============================== */
const KEEPSAKES = {
  chipped_bowl:  { name: "Chipped Bowl", icon: "🥣", text: "Heal 4 HP after every battle." },
  iron_ladle:    { name: "Iron Ladle", icon: "🍴", text: "Start each battle with 1 Umami." },
  bamboo_steamer:{ name: "Bamboo Steamer", icon: "🧺", text: "Start each battle with 5 Steam." },
  grandmas_note: { name: "Grandma's Note", icon: "💌", text: "Draw 1 extra card on turn 1." },
  chili_charm:   { name: "Chili Charm", icon: "🧿", text: "Enemies start each battle with 2 Burn." },
  big_pot:       { name: "The Big Pot", icon: "🫕", text: "+10 max HP, healed on pickup." },
  silk_apron:    { name: "Silk Apron", icon: "🎀", text: "Half your Steam carries to next turn." },
  thermos:       { name: "Bottomless Thermos", icon: "🧴", text: "Heal 1 HP at the start of your turn." },
  spice_rack:    { name: "Spice Rack", icon: "🗄️", text: "Cards simmer a 4th turn before boiling over." },
  lucky_cat:     { name: "Lucky Cat", icon: "🐱", text: "Earn 50% more coins." },
};

/* ============================== enemies ==============================
   moves: {kind: atk|block|buff|debuff|heal|steal, n, hits, label} */
const ENEMIES = {
  hungry_ghost: { name: "Hungry Ghost", hp: 30, art: "ghost", moves: [
    { kind: "atk", n: 6, label: "Nibble" }, { kind: "atk", n: 6, label: "Nibble" },
    { kind: "debuff", n: 1, label: "Chill you" }, { kind: "atk", n: 9, label: "Big bite" }] },
  alley_cat: { name: "Alley Cat", hp: 26, art: "cat", moves: [
    { kind: "atk", n: 4, hits: 2, label: "Swipe swipe" }, { kind: "steal", n: 12, label: "Steal coins" },
    { kind: "atk", n: 8, label: "Pounce" }] },
  dumpling_golem: { name: "Dumpling Golem", hp: 46, art: "golem", moves: [
    { kind: "atk", n: 9, label: "Squash" }, { kind: "block", n: 12, label: "Pleat armor" },
    { kind: "atk", n: 12, label: "Body slam" }] },
  chili_imp: { name: "Chili Imp", hp: 28, art: "imp", moves: [
    { kind: "atk", n: 5, burn: 2, label: "Spit seeds" }, { kind: "atk", n: 8, label: "Headbutt" },
    { kind: "buff", n: 2, label: "Get spicier" }] },
  noodle_witch: { name: "Noodle Witch", hp: 38, art: "witch", moves: [
    { kind: "debuff", n: 2, label: "Season you" }, { kind: "atk", n: 8, label: "Noodle lash" },
    { kind: "heal", n: 9, label: "Slurp broth" }, { kind: "atk", n: 11, label: "Broth wave" }] },
  lantern_moth: { name: "Lantern Moth", hp: 24, art: "moth", moves: [
    { kind: "atk", n: 3, hits: 3, label: "Flutter" }, { kind: "buff", n: 2, label: "Glow brighter" },
    { kind: "atk", n: 7, label: "Dive bomb" }] },
  turnip_knight: { name: "Turnip Knight", hp: 38, art: "knight", moves: [
    { kind: "block", n: 10, label: "Raise shield" }, { kind: "atk", n: 10, label: "Lance poke" },
    { kind: "atk", n: 6, hits: 2, label: "Double poke" }] },
  mushroom_twin: { name: "Mushroom Twin", hp: 22, art: "shroom", moves: [
    { kind: "atk", n: 5, label: "Spore puff" }, { kind: "atk", n: 7, label: "Cap bonk" },
    { kind: "block", n: 8, label: "Hide under cap" }] },
  food_critic: { name: "The Food Critic", hp: 74, art: "critic", elite: true, moves: [
    { kind: "atk", n: 11, label: "Fork jab" }, { kind: "debuff", n: 2, label: "One-star review" },
    { kind: "atk", n: 15, label: "Table flip" }, { kind: "block", n: 16, label: "Hide behind menu" }] },
  health_inspector: { name: "The Health Inspector", hp: 128, art: "inspector", boss: true, moves: [
    { kind: "atk", n: 13, label: "Clipboard smack" }, { kind: "steal", n: 20, label: "Issue a fine" },
    { kind: "block", n: 20, label: "Regulations!" }, { kind: "atk", n: 17, label: "Shut it down" },
    { kind: "buff", n: 3, label: "Cite violations" }, { kind: "atk", n: 10, hits: 2, label: "Red tape" }] },
};
const ENCOUNTERS = [
  ["hungry_ghost"], ["alley_cat"], ["lantern_moth", "lantern_moth"],
  ["dumpling_golem"], ["chili_imp", "hungry_ghost"], ["mushroom_twin", "mushroom_twin"],
  ["noodle_witch"], ["turnip_knight"], ["alley_cat", "chili_imp"],
  ["hungry_ghost", "hungry_ghost"], ["turnip_knight", "lantern_moth"],
  ["dumpling_golem", "chili_imp"], ["noodle_witch", "mushroom_twin"],
];

/* ============================== art (inline SVG) ============================== */
function artSVG(kind) {
  const eye = (x, y, r) => `<circle cx="${x}" cy="${y}" r="${r || 5}" fill="#2a1230"/>`;
  const A = {
    cart: `<svg viewBox="0 0 220 190">
      <rect x="30" y="52" width="160" height="14" rx="7" fill="#c23b2a"/>
      <path d="M30 52 L52 16 H168 L190 52 Z" fill="#f2762e"/>
      <path d="M52 16 L74 52 M96 16 L104 52 M140 16 L134 52 M168 16 L164 52" stroke="#fff3d6" stroke-width="9"/>
      <circle cx="66" cy="40" r="9" fill="#ffd98a"/><circle cx="110" cy="34" r="10" fill="#ff9d76"/><circle cx="154" cy="40" r="9" fill="#ffd98a"/>
      <rect x="42" y="66" width="136" height="74" rx="12" fill="#7a3b1e"/>
      <rect x="42" y="66" width="136" height="20" rx="10" fill="#96603a"/>
      <ellipse cx="110" cy="76" rx="44" ry="13" fill="#3a2140"/>
      <ellipse cx="110" cy="73" rx="40" ry="11" fill="#ffb347"/>
      <path d="M88 62 q6-14 0-24 M110 64 q7-16 0-28 M132 62 q6-14 0-24" stroke="#fff6e5" stroke-width="5" fill="none" stroke-linecap="round" opacity=".85"/>
      <circle cx="96" cy="72" r="4" fill="#7ec850"/><circle cx="122" cy="75" r="4" fill="#e85d1f"/><circle cx="110" cy="69" r="3.5" fill="#fff3d6"/>
      <rect x="58" y="98" width="104" height="30" rx="8" fill="#fff3d6"/>
      <text x="110" y="119" text-anchor="middle" font-size="16" font-weight="900" fill="#b34a1f" font-family="inherit">SOUP · 湯</text>
      <circle cx="66" cy="156" r="17" fill="#2a1230"/><circle cx="66" cy="156" r="7" fill="#c9a0ff"/>
      <circle cx="154" cy="156" r="17" fill="#2a1230"/><circle cx="154" cy="156" r="7" fill="#c9a0ff"/>
      <path d="M178 96 q26 4 24 26" stroke="#96603a" stroke-width="8" fill="none" stroke-linecap="round"/></svg>`,
    ghost: `<svg viewBox="0 0 220 190">
      <path d="M60 168 V86 a50 52 0 0 1 100 0 v82 l-17-15-16 15-17-15-17 15-16-15z" fill="#e8f4ff" opacity=".94"/>
      <path d="M60 168 V86 a50 52 0 0 1 100 0 v82 l-17-15-16 15-17-15-17 15-16-15z" fill="none" stroke="#9fc6e8" stroke-width="4"/>
      ${eye(88, 92, 7)}${eye(132, 92, 7)}
      <ellipse cx="110" cy="122" rx="15" ry="19" fill="#2a4a6e"/>
      <ellipse cx="110" cy="130" rx="9" ry="8" fill="#ff9d76"/>
      <circle cx="72" cy="112" r="9" fill="#ffb3c9" opacity=".8"/><circle cx="148" cy="112" r="9" fill="#ffb3c9" opacity=".8"/>
      <path d="M52 118 q-22 6-18 26 M168 118 q22 6 18 26" stroke="#cfe6ff" stroke-width="13" fill="none" stroke-linecap="round"/></svg>`,
    cat: `<svg viewBox="0 0 220 190">
      <path d="M164 150 q44-6 40-52" stroke="#3a2a4a" stroke-width="17" fill="none" stroke-linecap="round"/>
      <ellipse cx="108" cy="138" rx="58" ry="40" fill="#4a3560"/>
      <circle cx="84" cy="84" r="44" fill="#4a3560"/>
      <path d="M52 58 L44 16 L82 40 Z M116 58 L124 16 L86 40 Z" fill="#4a3560"/>
      <path d="M55 50 L50 28 L72 42 Z M113 50 L118 28 L96 42 Z" fill="#ff9db8"/>
      <ellipse cx="68" cy="84" rx="8" ry="11" fill="#ffd98a"/><ellipse cx="100" cy="84" rx="8" ry="11" fill="#ffd98a"/>
      ${eye(68, 86, 3.5)}${eye(100, 86, 3.5)}
      <path d="M78 102 q6 5 12 0" stroke="#ffb3c9" stroke-width="4" fill="none" stroke-linecap="round"/>
      <path d="M30 96 h30 M34 108 l28-4 M138 96 h-30 M134 108 l-28-4" stroke="#cdb4e8" stroke-width="3" stroke-linecap="round"/>
      <circle cx="84" cy="128" r="10" fill="#ffd98a"/><text x="84" y="134" text-anchor="middle" font-size="13" font-weight="900" fill="#8a5a00">¥</text>
      <ellipse cx="66" cy="172" rx="17" ry="9" fill="#3a2a4a"/><ellipse cx="128" cy="172" rx="17" ry="9" fill="#3a2a4a"/></svg>`,
    golem: `<svg viewBox="0 0 220 190">
      <path d="M36 150 a74 62 0 0 1 148 0 q-74 26-148 0z" fill="#fff3d6"/>
      <path d="M36 150 a74 62 0 0 1 148 0" fill="none" stroke="#e0bd8a" stroke-width="5"/>
      <path d="M62 102 q10-22 24-8 M92 88 q12-24 26-9 M122 88 q13-22 25-7" stroke="#e0bd8a" stroke-width="9" fill="none" stroke-linecap="round"/>
      ${eye(84, 128, 6)}${eye(136, 128, 6)}
      <path d="M96 148 q14 10 28 0" stroke="#8a5a2a" stroke-width="5" fill="none" stroke-linecap="round"/>
      <circle cx="64" cy="142" r="9" fill="#ffb3a7" opacity=".85"/><circle cx="156" cy="142" r="9" fill="#ffb3a7" opacity=".85"/>
      <ellipse cx="110" cy="176" rx="72" ry="11" fill="#5c2e12" opacity=".45"/></svg>`,
    imp: `<svg viewBox="0 0 220 190">
      <path d="M110 14 q16 26 4 44 q44 10 40 62 q-4 52-44 56 q-40-4-44-56 q-4-52 40-62 q-12-18 4-44z" fill="#d63c14"/>
      <path d="M110 14 q16 26 4 44" fill="none" stroke="#7ec850" stroke-width="11" stroke-linecap="round"/>
      <path d="M84 52 q-24 44-8 92" stroke="#ff8a5c" stroke-width="10" fill="none" stroke-linecap="round" opacity=".8"/>
      ${eye(90, 104, 6)}${eye(130, 104, 6)}
      <path d="M88 134 q22 16 44 0 l-7 14 h-30z" fill="#fff6e5"/>
      <path d="M64 122 q-30 2-34 26 M156 122 q30 2 34 26" stroke="#b32e0e" stroke-width="13" fill="none" stroke-linecap="round"/></svg>`,
    witch: `<svg viewBox="0 0 220 190">
      <path d="M56 178 L78 84 h64 l22 94z" fill="#5b2a6e"/>
      <circle cx="110" cy="66" r="34" fill="#f2c9a0"/>
      <path d="M34 58 a82 20 0 0 0 152 0 a82 20 0 0 0-152 0z" fill="#3a1c5e"/>
      <path d="M72 52 L104 4 q10 30 34 44z" fill="#3a1c5e"/>
      <path d="M70 50 h84 l4 12 h-92z" fill="#f2762e"/>
      ${eye(96, 68, 5)}${eye(124, 68, 5)}
      <path d="M98 88 q12 8 24 0" stroke="#8a3b5e" stroke-width="4.5" fill="none" stroke-linecap="round"/>
      <path d="M78 84 q-8 44 6 70 M142 84 q8 44-6 70" stroke="#ffd98a" stroke-width="7" fill="none" stroke-linecap="round"/>
      <rect x="158" y="70" width="7" height="86" rx="3" fill="#96603a" transform="rotate(14 161 113)"/>
      <path d="M178 62 q14 18-2 30 q-16-8-8-26" stroke="#ffe9b8" stroke-width="6" fill="none" stroke-linecap="round"/></svg>`,
    moth: `<svg viewBox="0 0 220 190">
      <ellipse cx="52" cy="84" rx="46" ry="30" fill="#ffb3c9" transform="rotate(-28 52 84)"/>
      <ellipse cx="168" cy="84" rx="46" ry="30" fill="#ffb3c9" transform="rotate(28 168 84)"/>
      <ellipse cx="62" cy="132" rx="36" ry="22" fill="#ffd9ec" transform="rotate(24 62 132)"/>
      <ellipse cx="158" cy="132" rx="36" ry="22" fill="#ffd9ec" transform="rotate(-24 158 132)"/>
      <circle cx="48" cy="78" r="10" fill="#8f2f6e"/><circle cx="172" cy="78" r="10" fill="#8f2f6e"/>
      <ellipse cx="110" cy="108" rx="27" ry="52" fill="#fff3d6"/>
      <circle cx="110" cy="56" r="24" fill="#ffe9c4"/>
      ${eye(100, 54, 5)}${eye(120, 54, 5)}
      <path d="M96 36 q-16-24-34-26 M124 36 q16-24 34-26" stroke="#8a5a2a" stroke-width="5" fill="none" stroke-linecap="round"/>
      <circle cx="110" cy="118" r="17" fill="#ffd98a"/><circle cx="110" cy="118" r="26" fill="#ffd98a" opacity=".3"/></svg>`,
    knight: `<svg viewBox="0 0 220 190">
      <path d="M110 178 q-52-16-52-76 q0-48 52-52 q52 4 52 52 q0 60-52 76z" fill="#fff6e5"/>
      <path d="M110 52 q-4-30-30-40 M110 52 q2-34 26-46 M110 52 q16-26 40-28" stroke="#5da244" stroke-width="13" fill="none" stroke-linecap="round"/>
      <rect x="66" y="84" width="88" height="17" rx="8" fill="#8a93a6"/>
      ${eye(90, 92, 5)}${eye(130, 92, 5)}
      <path d="M96 130 q14 9 28 0" stroke="#c98a6a" stroke-width="5" fill="none" stroke-linecap="round"/>
      <path d="M168 60 l34-34 M196 20 l10 10-16 4z" stroke="#c9d4e8" stroke-width="8" stroke-linecap="round"/>
      <path d="M38 104 q-18 34 6 58 l22-14 q-16-22-12-44z" fill="#c23b2a"/>
      <circle cx="52" cy="128" r="9" fill="#ffd98a"/></svg>`,
    shroom: `<svg viewBox="0 0 220 190">
      <path d="M84 178 v-52 q0-16 26-16 t26 16 v52z" fill="#fff3d6"/>
      <path d="M30 116 a80 58 0 0 1 160 0 q-80 20-160 0z" fill="#c23b2a"/>
      <circle cx="76" cy="84" r="13" fill="#fff6e5"/><circle cx="132" cy="70" r="16" fill="#fff6e5"/><circle cx="162" cy="98" r="10" fill="#fff6e5"/>
      ${eye(96, 140, 6)}${eye(124, 140, 6)}
      <ellipse cx="110" cy="160" rx="9" ry="6" fill="#8a3b2a"/>
      <path d="M82 148 q-26 4-28 24 M138 148 q26 4 28 24" stroke="#f2ddba" stroke-width="12" fill="none" stroke-linecap="round"/></svg>`,
    critic: `<svg viewBox="0 0 220 190">
      <path d="M62 182 L76 96 h68 l14 86z" fill="#2e3a5c"/>
      <path d="M96 96 h28 l-14 44z" fill="#fff6e5"/>
      <path d="M104 100 h12 l-3 34 h-6z" fill="#c23b2a"/>
      <circle cx="110" cy="62" r="36" fill="#f2c9a0"/>
      <path d="M74 56 a36 34 0 0 1 72 0 l0-8 a36 30 0 0 0-72 0z" fill="#4a4a55"/>
      <circle cx="94" cy="64" r="14" fill="none" stroke="#2a1230" stroke-width="4"/>
      <circle cx="128" cy="64" r="14" fill="none" stroke="#2a1230" stroke-width="4"/>
      <path d="M108 64 h6" stroke="#2a1230" stroke-width="4"/>
      ${eye(94, 64, 4)}${eye(128, 64, 4)}
      <path d="M94 92 q16-8 32 0" stroke="#8a3b5e" stroke-width="5" fill="none" stroke-linecap="round"/>
      <rect x="150" y="104" width="46" height="60" rx="6" fill="#fff8ea" transform="rotate(8 173 134)"/>
      <text x="173" y="130" text-anchor="middle" font-size="19" fill="#c23b2a" transform="rotate(8 173 134)">★☆☆☆☆</text>
      <path d="M158 144 h30 M158 154 h22" stroke="#b8a888" stroke-width="4" transform="rotate(8 173 134)"/></svg>`,
    inspector: `<svg viewBox="0 0 220 190">
      <path d="M58 184 L72 92 h76 l14 92z" fill="#23403c"/>
      <path d="M94 92 h32 l-16 50z" fill="#e8f4ee"/>
      <path d="M103 96 h14 l-4 40 h-6z" fill="#12836e"/>
      <circle cx="110" cy="58" r="37" fill="#e8b88a"/>
      <path d="M70 50 a40 36 0 0 1 80 0 l4 10 h-88z" fill="#17524a"/>
      <rect x="64" y="56" width="92" height="9" rx="4" fill="#0e352f"/>
      <circle cx="110" cy="34" r="10" fill="#ffd98a"/>
      <path d="M84 66 l18 5 M136 66 l-18 5" stroke="#2a1230" stroke-width="5" stroke-linecap="round"/>
      ${eye(94, 76, 4.5)}${eye(126, 76, 4.5)}
      <path d="M94 98 h32" stroke="#8a3b2a" stroke-width="5" stroke-linecap="round"/>
      <rect x="146" y="88" width="52" height="70" rx="6" fill="#96603a" transform="rotate(-7 172 123)"/>
      <rect x="152" y="96" width="40" height="54" rx="4" fill="#fff8ea" transform="rotate(-7 172 123)"/>
      <path d="M158 112 h28 M158 124 h28 M158 136 h18" stroke="#7a9a8e" stroke-width="4" transform="rotate(-7 172 123)"/>
      <circle cx="184" cy="146" r="12" fill="#c23b2a"/><text x="184" y="151" text-anchor="middle" font-size="11" font-weight="900" fill="#fff">!</text></svg>`,
  };
  return A[kind] || A.ghost;
}
function lanternRow() {
  let s = `<svg viewBox="0 0 1280 130" preserveAspectRatio="none">`;
  const cols = ["#ff9d76", "#ffd98a", "#ff8fb3", "#7ef0c9", "#c9a0ff"];
  for (let row = 0; row < 2; row++) {
    const y0 = row * 44 - 6;
    s += `<path d="M-20 ${y0 + 26} Q 640 ${y0 + 92} 1300 ${y0 + 20}" stroke="rgba(20,6,32,.8)" stroke-width="3" fill="none"/>`;
    for (let i = 0; i < 11; i++) {
      const t = i / 10, x = -10 + t * 1300;
      const y = (1 - t) * (1 - t) * (y0 + 26) + 2 * (1 - t) * t * (y0 + 92) + t * t * (y0 + 20);
      const c = cols[(i + row * 2) % cols.length], r = row ? 13 : 16;
      s += `<line x1="${x}" y1="${y}" x2="${x}" y2="${y + 12}" stroke="rgba(20,6,32,.8)" stroke-width="2.5"/>
        <ellipse cx="${x}" cy="${y + 12 + r}" rx="${r * 0.82}" ry="${r}" fill="${c}" opacity=".92"/>
        <ellipse cx="${x}" cy="${y + 12 + r}" rx="${r * 1.7}" ry="${r * 1.7}" fill="${c}" opacity=".14"/>`;
    }
  }
  return s + "</svg>";
}

/* ============================== game state ============================== */
const params = new URLSearchParams(location.search);
const G = {
  screen: "title", seed: 0, hp: 84, maxHp: 84, coins: 60,
  deck: [], keepsakes: [], map: [], floor: -1, nodeId: null,
  combat: null, reward: null, shop: null, event: null,
  stats: { battles: 0, served: 0, cardsPlayed: 0, simmered: 0, boiled: 0 },
  log: [], banner: "", toast: "", busy: false, selected: -1,
};
function newCard(id, up) { return { id, up: !!up, simmer: 0, uid: Math.random().toString(36).slice(2, 9) }; }
function cardFx(card) {
  const def = CARDS[card.id];
  return Object.assign({}, def.fx, card.up ? def.up : {});
}
function simmerBonus() {
  return G.combat && G.combat.powers.slow ? 4 : 2;
}
function simmerCap() { return G.keepsakes.includes("spice_rack") ? 4 : 3; }
function cardText(card) {
  const def = CARDS[card.id], fx = cardFx(card);
  const bonus = card.simmer * simmerBonus();
  let shownDmg = (fx.dmg || 0) + bonus + (G.combat ? G.combat.umami : 0);
  if (G.combat && G.combat.playerFull > 0 && fx.dmg) shownDmg = Math.floor(shownDmg * 0.75);
  return def.text
    .replace("{d}", `<b>${shownDmg}</b>`)
    .replace("{b}", `<b>${(fx.block || 0) + bonus}</b>`)
    .replace("{n}", `<b>${fx.draw || 0}</b>`)
    .replace("{burn}", `<b>${fx.burn || 0}</b>`)
    .replace("{full}", `<b>${fx.full || 0}</b>`)
    .replace("{seasoned}", `<b>${fx.seasoned || 0}</b>`)
    .replace("{heal}", `<b>${fx.heal || 0}</b>`)
    .replace("{umami}", `<b>${fx.umami || 0}</b>`)
    .replace("{energy}", `<b>${fx.energy || 0}</b>`);
}
function hasKeep(id) { return G.keepsakes.includes(id); }
function gainCoins(n) {
  if (hasKeep("lucky_cat")) n = Math.round(n * 1.5);
  G.coins += n;
  return n;
}
function heal(n) { G.hp = clamp(G.hp + n, 0, G.maxHp); }
function addLog(msg) { G.log.unshift(msg); G.log = G.log.slice(0, 4); }
function showToast(msg) {
  G.toast = msg;
  render();
  setTimeout(() => { if (G.toast === msg) { G.toast = ""; render(); } }, 2600);
}

function startRun(seed) {
  G.seed = seed;
  rng = mulberry32(seed);
  G.hp = G.maxHp = 84;
  G.coins = 60;
  G.deck = [
    ...Array.from({ length: 5 }, () => newCard("ladle_whack")),
    ...Array.from({ length: 4 }, () => newCard("pot_lid")),
    newCard("second_helping"),
  ];
  G.keepsakes = [];
  G.floor = -1; G.nodeId = null; G.combat = null;
  G.stats = { battles: 0, served: 0, cardsPlayed: 0, simmered: 0, boiled: 0 };
  G.map = genMap();
  G.screen = "map";
  sfx.win();
  render();
}

/* ============================== map ============================== */
const NODE_TYPES = {
  battle: { icon: "🍜", label: "Stall" },
  elite:  { icon: "⭐", label: "Critic" },
  rest:   { icon: "🍵", label: "Tea break" },
  shop:   { icon: "🏮", label: "Spice shop" },
  event:  { icon: "❓", label: "Alley" },
  boss:   { icon: "📋", label: "Inspector" },
};
function genMap() {
  const floors = [];
  const FLOORS = 9;
  for (let f = 0; f < FLOORS; f++) {
    const count = f === 0 ? 3 : ri(3, 4);
    const nodes = [];
    for (let i = 0; i < count; i++) {
      let type = "battle";
      const roll = rng();
      if (f === 0) type = "battle";
      else if (f === FLOORS - 1) type = i === 0 ? "rest" : (roll < 0.5 ? "shop" : "battle");
      else if (roll < 0.14 && f >= 3) type = "elite";
      else if (roll < 0.3) type = "event";
      else if (roll < 0.42) type = "shop";
      else if (roll < 0.54 && f >= 2) type = "rest";
      nodes.push({
        id: `f${f}n${i}`, floor: f, type,
        x: 15 + (70 * (count === 1 ? 0.5 : i / (count - 1))) + (f % 2 ? 1.5 : -1.5),
        y: 91 - f * 8.9,
        next: [], done: false,
      });
    }
    floors.push(nodes);
  }
  floors.push([{ id: "boss", floor: FLOORS, type: "boss", x: 50, y: 6, next: [], done: false }]);
  for (let f = 0; f < floors.length - 1; f++) {
    for (const node of floors[f]) {
      const targets = [...floors[f + 1]]
        .sort((a, b) => Math.abs(a.x - node.x) - Math.abs(b.x - node.x))
        .slice(0, rng() < 0.55 ? 2 : 1);
      node.next = targets.map(t => t.id);
    }
    // every node on the next floor reachable from somewhere
    for (const t of floors[f + 1]) {
      if (!floors[f].some(n => n.next.includes(t.id))) {
        const near = [...floors[f]].sort((a, b) => Math.abs(a.x - t.x) - Math.abs(b.x - t.x))[0];
        near.next.push(t.id);
      }
    }
  }
  return floors;
}
function nodeById(id) {
  for (const floor of G.map) for (const n of floor) if (n.id === id) return n;
  return null;
}
function reachableIds() {
  if (!G.nodeId) return G.map[0].map(n => n.id);
  const cur = nodeById(G.nodeId);
  return cur ? cur.next : [];
}
function enterNode(id) {
  if (G.busy || !reachableIds().includes(id)) return;
  const node = nodeById(id);
  G.nodeId = id;
  G.floor = node.floor;
  node.done = true;
  if (node.type === "battle") startCombat(pick(ENCOUNTERS), false);
  else if (node.type === "elite") startCombat(["food_critic"], true);
  else if (node.type === "boss") startCombat(["health_inspector"], true);
  else if (node.type === "rest") { G.screen = "rest"; render(); }
  else if (node.type === "shop") openShop();
  else if (node.type === "event") openEvent();
}

/* ============================== combat ============================== */
function makeEnemy(id, floorScale) {
  const def = ENEMIES[id];
  const hp = Math.round(def.hp * (def.boss || def.elite ? 1 : 1 + floorScale * 0.03));
  return {
    id, name: def.name, art: def.art, hp, maxHp: hp, block: 0,
    burn: hasKeep("chili_charm") ? 2 : 0, seasoned: 0, full: 0, umami: 0,
    moveIdx: ri(0, def.moves.length - 1), def, flash: false,
  };
}
function startCombat(ids, isElite) {
  const drawPile = shuffle(G.deck.map(c => ({ ...c, simmer: 0 })));
  G.combat = {
    enemies: ids.map(id => makeEnemy(id, Math.max(0, G.floor))),
    drawPile, hand: [], discard: [], exhaust: [],
    energy: 3, block: hasKeep("bamboo_steamer") ? 5 : 0,
    umami: hasKeep("iron_ladle") ? 1 : 0,
    playerFull: 0, playerSeasoned: 0, playerBurn: 0,
    powers: {}, turn: 0, elite: isElite,
    boss: ids.includes("health_inspector"),
  };
  G.screen = "combat";
  G.log = [];
  G.selected = -1;
  addLog(G.combat.boss ? "Dawn breaks. The Health Inspector arrives!" :
    isElite ? "The Food Critic sharpens a fork…" : "Hungry spirits block the alley!");
  addLog("Hold cards to SIMMER them +2 per turn — but a 3rd simmer boils over!");
  beginTurn(true);
}
function drawCards(n) {
  const c = G.combat;
  for (let i = 0; i < n; i++) {
    if (c.hand.length >= 8) { addLog("Hand full — the rest stays in the pot."); return; }
    if (!c.drawPile.length) {
      if (!c.discard.length) return;
      c.drawPile = shuffle(c.discard);
      c.discard = [];
      addLog("Reshuffled the discard into the deck.");
    }
    c.hand.push(c.drawPile.pop());
  }
}
function beginTurn(first) {
  const c = G.combat;
  c.turn++;
  c.energy = 3;
  if (!first) {
    c.block = hasKeep("silk_apron") ? Math.floor(c.block / 2) : 0;
  }
  if (c.powers.lid) c.block += 3;
  if (hasKeep("thermos") && G.hp < G.maxHp) heal(1);
  if (c.playerBurn > 0) {
    damagePlayer(c.playerBurn, true);
    addLog(`Chili burn stings for ${c.playerBurn}.`);
    c.playerBurn = Math.max(0, c.playerBurn - 1);
    if (checkDeath()) return;
  }
  drawCards(first && hasKeep("grandmas_note") ? 6 : 5 - Math.min(c.hand.length, 4) + (c.hand.length ? 0 : 0) || 5);
  // draw up to a 5-card hand (simmered cards stay), min 1 fresh card
  G.selected = -1;
  render();
}
function intentOf(enemy) {
  const move = enemy.def.moves[enemy.moveIdx % enemy.def.moves.length];
  return move;
}
function intentText(enemy) {
  const m = intentOf(enemy);
  if (m.kind === "atk") {
    let n = m.n + enemy.umami;
    if (enemy.full > 0) n = Math.floor(n * 0.75);
    return `⚔ ${n}${m.hits ? "×" + m.hits : ""} ${m.label}`;
  }
  if (m.kind === "block") return `🛡 ${m.n} ${m.label}`;
  if (m.kind === "buff") return `⬆ ${m.label}`;
  if (m.kind === "debuff") return `☠ ${m.label}`;
  if (m.kind === "heal") return `✚ ${m.n} ${m.label}`;
  if (m.kind === "steal") return `🪙 ${m.label}`;
  return m.label;
}
function damageEnemy(enemy, amount) {
  if (enemy.seasoned > 0) amount = Math.floor(amount * 1.5);
  const blocked = Math.min(enemy.block, amount);
  enemy.block -= blocked;
  const dealt = amount - blocked;
  enemy.hp -= dealt;
  enemy.flash = true;
  floatNum(enemy, dealt > 0 ? `-${dealt}` : "blocked", "hurt");
  sfx.hit();
  if (enemy.hp <= 0) G.stats.served++;
  return dealt;
}
function damagePlayer(amount, ignoreBlock) {
  const c = G.combat;
  if (c.playerSeasoned > 0 && !ignoreBlock) amount = Math.floor(amount * 1.5);
  let dealt = amount;
  if (!ignoreBlock && c) {
    const blocked = Math.min(c.block, amount);
    c.block -= blocked;
    dealt = amount - blocked;
  }
  G.hp -= dealt;
  if (dealt > 0) sfx.hurt();
  return dealt;
}
function floatNum(target, text, cls) {
  const el = document.createElement("div");
  el.className = "floatnum " + (cls || "");
  el.textContent = text;
  let x = window.innerWidth * 0.22, y = window.innerHeight * 0.34;
  if (target && target.name) {
    const idx = G.combat.enemies.indexOf(target);
    x = window.innerWidth * (0.52 + idx * 0.17);
    y = window.innerHeight * (0.3 + (idx % 2) * 0.05);
  }
  el.style.left = x + "px";
  el.style.top = y + "px";
  document.body.appendChild(el);
  setTimeout(() => el.remove(), 1050);
}
function aliveEnemies() { return G.combat.enemies.filter(e => e.hp > 0); }

async function playCard(handIdx, targetIdx) {
  const c = G.combat;
  if (!c || G.busy) return;
  const card = c.hand[handIdx];
  if (!card) return;
  const def = CARDS[card.id], fx = cardFx(card);
  if (def.cost > c.energy) { showToast("Not enough ladles! 🥄"); return; }
  const needsTarget = def.type === "attack" && !fx.all && fx.dmg;
  if (needsTarget && (targetIdx === undefined || !c.enemies[targetIdx] || c.enemies[targetIdx].hp <= 0)) {
    G.selected = handIdx;
    render();
    return;
  }
  G.busy = true;
  G.selected = -1;
  c.energy -= def.cost;
  c.hand.splice(handIdx, 1);
  G.stats.cardsPlayed++;
  const bonus = card.simmer * simmerBonus();
  sfx.card();
  addLog(`Played ${def.name}${card.simmer ? ` (simmered ×${card.simmer}!)` : ""}.`);
  const targets = fx.all ? aliveEnemies() : (needsTarget ? [c.enemies[targetIdx]] : []);
  if (fx.dmg) {
    const hits = fx.hits || 1;
    for (let h = 0; h < hits; h++) {
      let dmg = fx.dmg + bonus + c.umami;
      if (c.playerFull > 0) dmg = Math.floor(dmg * 0.75);
      for (const t of targets) if (t.hp > 0) damageEnemy(t, dmg);
      render();
      await sleep(210);
    }
  }
  for (const t of targets) {
    if (t.hp <= 0) continue;
    if (fx.burn) t.burn += fx.burn;
    if (fx.seasoned) t.seasoned += fx.seasoned;
    if (fx.full) t.full += fx.full;
  }
  if (fx.block) { c.block += fx.block + bonus; sfx.block(); }
  if (fx.heal) { heal(fx.heal); floatNum(null, `+${fx.heal} HP`, "heal"); }
  if (fx.umami) c.umami += fx.umami;
  if (fx.energy) c.energy += fx.energy;
  if (fx.power) c.powers[fx.power] = true;
  if (fx.draw) drawCards(fx.draw);
  if (def.simmerDraw && card.simmer > 0) drawCards(1);
  card.simmer = 0;
  if (fx.exhaust || def.type === "power") c.exhaust.push(card);
  else c.discard.push(card);
  G.busy = false;
  render();
  if (!aliveEnemies().length) await winCombat();
}
async function endTurn() {
  const c = G.combat;
  if (!c || G.busy) return;
  G.busy = true;
  G.selected = -1;
  // simmer: cards left in hand grow, then risk boiling over
  const kept = [];
  for (const card of c.hand) {
    card.simmer++;
    if (card.simmer >= simmerCap()) {
      G.stats.boiled++;
      addLog(`💨 ${CARDS[card.id].name} boiled over and is lost!`);
      c.exhaust.push(card);
      damagePlayer(2, true);
      floatNum(null, "BOIL OVER -2", "hurt");
    } else {
      G.stats.simmered++;
      kept.push(card);
    }
  }
  if (kept.length) { addLog(`♨ ${kept.length} card(s) simmer: +${simmerBonus()} stronger.`); sfx.simmer(); }
  c.hand = kept;
  render();
  if (checkDeath()) { G.busy = false; return; }
  await sleep(420);
  // enemies act
  for (const enemy of aliveEnemies()) {
    if (enemy.burn > 0) {
      enemy.hp -= enemy.burn;
      floatNum(enemy, `🔥-${enemy.burn}`, "hurt");
      addLog(`${enemy.name} burns for ${enemy.burn}.`);
      enemy.burn = Math.max(0, enemy.burn - 1);
      render();
      await sleep(330);
      if (enemy.hp <= 0) { G.stats.served++; continue; }
    }
    const m = intentOf(enemy);
    enemy.moveIdx++;
    if (m.kind === "atk") {
      const hits = m.hits || 1;
      for (let h = 0; h < hits; h++) {
        let n = m.n + enemy.umami;
        if (enemy.full > 0) n = Math.floor(n * 0.75);
        const dealt = damagePlayer(n);
        floatNum(null, dealt > 0 ? `-${dealt}` : "blocked", "hurt");
        render();
        await sleep(300);
        if (checkDeath()) { G.busy = false; return; }
      }
      if (m.burn) { c.playerBurn += m.burn; addLog(`Chili seeds! You burn for ${m.burn}.`); }
      addLog(`${enemy.name}: ${m.label}.`);
    } else if (m.kind === "block") {
      enemy.block += m.n; addLog(`${enemy.name} gains ${m.n} block.`);
    } else if (m.kind === "buff") {
      enemy.umami += m.n; addLog(`${enemy.name} powers up (+${m.n}).`);
    } else if (m.kind === "debuff") {
      if (enemy.id === "noodle_witch") { c.playerSeasoned += m.n; addLog("You are Seasoned: +50% damage taken."); }
      else { c.playerFull += m.n; addLog("You feel Full and sluggish."); }
    } else if (m.kind === "heal") {
      enemy.hp = Math.min(enemy.maxHp, enemy.hp + m.n);
      floatNum(enemy, `+${m.n}`, "heal");
    } else if (m.kind === "steal") {
      const lost = Math.min(G.coins, m.n);
      G.coins -= lost;
      addLog(`${enemy.name} takes ${lost} coins!`);
      sfx.coin();
    }
    if (enemy.seasoned > 0) enemy.seasoned--;
    if (enemy.full > 0) enemy.full--;
    render();
    await sleep(360);
  }
  if (c.playerFull > 0) c.playerFull--;
  if (c.playerSeasoned > 0) c.playerSeasoned--;
  G.busy = false;
  if (!aliveEnemies().length) { await winCombat(); return; }
  beginTurn(false);
}
function checkDeath() {
  if (G.hp > 0) return false;
  G.hp = 0;
  G.screen = "gameover";
  render();
  return true;
}
async function winCombat() {
  const c = G.combat;
  G.busy = true;
  G.stats.battles++;
  G.banner = c.boss ? "★ THE INSPECTOR APPROVES ★" : "★ SERVED! ★";
  sfx.win();
  render();
  await sleep(1300);
  G.banner = "";
  G.busy = false;
  heal(3); // a taste of your own soup
  if (hasKeep("chipped_bowl")) heal(4);
  if (c.boss) { G.screen = "victory"; render(); return; }
  const coins = gainCoins(c.elite ? ri(45, 65) : ri(18, 32));
  const choices = shuffle([...POOL]).slice(0, 3).map(id => newCard(id));
  let keepsake = null;
  if (c.elite) {
    const unowned = Object.keys(KEEPSAKES).filter(k => !G.keepsakes.includes(k));
    if (unowned.length) keepsake = pick(unowned);
  }
  G.reward = { coins, choices, keepsake };
  G.screen = "reward";
  sfx.coin();
  render();
}

/* ============================== between battles ============================== */
function claimReward(idx) {
  if (idx >= 0 && G.reward.choices[idx]) {
    G.deck.push(G.reward.choices[idx]);
    showToast(`${CARDS[G.reward.choices[idx].id].name} added to your deck!`);
  }
  if (G.reward.keepsake) {
    G.keepsakes.push(G.reward.keepsake);
    if (G.reward.keepsake === "big_pot") { G.maxHp += 10; heal(10); }
  }
  G.reward = null;
  G.screen = "map";
  render();
}
function openShop() {
  const cards = shuffle([...POOL]).slice(0, 3).map(id => ({
    card: newCard(id), price: ri(45, 85), sold: false,
  }));
  const unowned = Object.keys(KEEPSAKES).filter(k => !G.keepsakes.includes(k));
  G.shop = {
    cards,
    keepsake: unowned.length ? { id: pick(unowned), price: ri(110, 150), sold: false } : null,
    healPrice: 40, healed: false, removePrice: 60, removed: false,
  };
  G.screen = "shop";
  render();
}
function buyCard(i) {
  const item = G.shop.cards[i];
  if (!item || item.sold || G.coins < item.price) return;
  G.coins -= item.price;
  item.sold = true;
  G.deck.push(item.card);
  sfx.coin();
  render();
}
function buyKeepsake() {
  const k = G.shop.keepsake;
  if (!k || k.sold || G.coins < k.price) return;
  G.coins -= k.price;
  k.sold = true;
  G.keepsakes.push(k.id);
  if (k.id === "big_pot") { G.maxHp += 10; heal(10); }
  sfx.coin();
  render();
}
function buyHeal() {
  if (G.shop.healed || G.coins < G.shop.healPrice) return;
  G.coins -= G.shop.healPrice;
  G.shop.healed = true;
  heal(18);
  sfx.coin();
  render();
}
function restHeal() {
  heal(Math.round(G.maxHp * 0.3));
  sfx.win();
  G.screen = "map";
  render();
}
function restUpgrade() { G.screen = "upgrade"; render(); }
function upgradeCard(deckIdx) {
  const card = G.deck[deckIdx];
  if (!card || card.up) return;
  card.up = true;
  showToast(`${CARDS[card.id].name}+ upgraded!`);
  G.screen = "map";
  render();
}
const EVENTS = [
  {
    title: "The Wishing Well of Broth",
    body: "A well in the alley bubbles with golden broth. A sign reads: “Toss a coin, make a wish. Toss a card, make it stronger. Drink, and take your chances.”",
    choices: [
      { label: "Toss 30 coins — heal 14", can: () => G.coins >= 30, run: () => { G.coins -= 30; heal(14); return "The broth glows. You feel restored."; } },
      { label: "Drink deep — heal 8, gain a random card", run: () => { heal(8); const c = newCard(pick(POOL)); G.deck.push(c); return `Warm and strange. You learn ${CARDS[c.id].name}.`; } },
      { label: "Walk on", run: () => "Some wells are best left bubbling." },
    ],
  },
  {
    title: "A Rival Cart",
    body: "Old Man Fen's cart blocks the alley. “Your soup smells like dishwater,” he grins. “Care to wager on a cook-off, or buy my secret spice?”",
    choices: [
      { label: "Cook-off! Lose 8 HP, gain 70 coins", run: () => { G.hp = Math.max(1, G.hp - 8); gainCoins(70); return "You win by a ladle. Fen pays up, grumbling."; } },
      { label: "Buy secret spice — 50 coins, random keepsake", can: () => G.coins >= 50, run: () => {
          G.coins -= 50;
          const unowned = Object.keys(KEEPSAKES).filter(k => !G.keepsakes.includes(k));
          if (!unowned.length) { heal(10); return "He has nothing new — but the tea is on him. Heal 10."; }
          const k = pick(unowned); G.keepsakes.push(k);
          if (k === "big_pot") { G.maxHp += 10; heal(10); }
          return `You gain ${KEEPSAKES[k].name}: ${KEEPSAKES[k].text}`;
        } },
      { label: "Bow and pass", run: () => "Fen nods, almost respectful." },
    ],
  },
  {
    title: "The Sleeping Giant",
    body: "A giant snores across the alley, a treasure pouch rising and falling on his belly. His dreams smell of dumplings.",
    choices: [
      { label: "Sneak the pouch — gain 55 coins", run: () => { gainCoins(55); return "Light fingers, full pouch. He dreams on."; } },
      { label: "Leave a bowl — heal 12, upgrade a random card", run: () => {
          heal(12);
          const plain = G.deck.filter(c => !c.up);
          if (plain.length) { const c = pick(plain); c.up = true; return `He wakes, tastes, and blesses your ${CARDS[c.id].name}+.`; }
          return "He wakes, tastes, and smiles. Heal 12.";
        } },
      { label: "Climb over — lose 6 HP", run: () => { G.hp = Math.max(1, G.hp - 6); return "You slip on a dumpling. Ouch."; } },
    ],
  },
  {
    title: "Grandma's Shrine",
    body: "A tiny shrine, a photo, an empty bowl. The incense smoke curls into the shape of a ladle. She is watching.",
    choices: [
      { label: "Offer your best card — remove it, gain 12 max HP", run: () => {
          if (G.deck.length > 5) G.deck.splice(ri(0, G.deck.length - 1), 1);
          G.maxHp += 12; heal(12);
          return "The smoke bows back. You feel stronger.";
        } },
      { label: "Pray — heal 10", run: () => { heal(10); return "Warmth, like the first bowl she ever served you."; } },
      { label: "Light incense — gain a random card", run: () => { const c = newCard(pick(POOL), true); G.deck.push(c); return `A recipe surfaces in memory: ${CARDS[c.id].name}+.`; } },
    ],
  },
];
function openEvent() {
  G.event = { def: pick(EVENTS), result: null };
  G.screen = "event";
  render();
}
function chooseEvent(i) {
  const choice = G.event.def.choices[i];
  if (choice.can && !choice.can()) return;
  G.event.result = choice.run();
  sfx.coin();
  render();
}
function backToMap() { G.screen = "map"; render(); }

/* ============================== rendering ============================== */
function backdrop() {
  return `<div class="sky"></div><div class="moon"></div>
    <div class="lanterns">${lanternRow()}</div><div class="stalls"></div><div class="ground"></div>`;
}
function topbar() {
  const keeps = G.keepsakes.map(k =>
    `<div class="keep" title="${esc(KEEPSAKES[k].name)}: ${esc(KEEPSAKES[k].text)}">${KEEPSAKES[k].icon}</div>`).join("");
  return `<div class="topbar">
    <span class="brand">🍲 Midnight Soup Cart</span>
    <span class="pill hp">❤ ${G.hp}/${G.maxHp}</span>
    <span class="pill coin">🪙 ${G.coins}</span>
    <span class="pill deck">🂠 Deck ${G.deck.length}</span>
    <span class="pill">🌙 Alley ${Math.max(0, G.floor) + 1}/10</span>
    <span class="keepsakes">${keeps}</span>
    <span class="spacer"></span>
    <button class="iconbtn" onclick="SOUP.toggleMute()">${muted ? "🔇 Muted" : "🔊 Sound"}</button>
    <button class="iconbtn" onclick="SOUP.showDeck()">View deck</button>
  </div>`;
}
function cardHTML(card, opts) {
  opts = opts || {};
  const def = CARDS[card.id];
  const unplayable = opts.unplayable ? " unplayable" : "";
  const selected = opts.selected ? " selected" : "";
  const statik = opts.static ? " static" : "";
  const rot = opts.rot ? `transform: rotate(${opts.rot}deg) translateY(${Math.abs(opts.rot) * 2.2}px);` : "";
  const simmer = card.simmer > 0
    ? `<div class="simmer">♨ SIMMER ×${card.simmer} +${card.simmer * simmerBonus()}</div>` : "";
  const click = opts.onclick ? `onclick="${opts.onclick}"` : "";
  return `<div class="card ${def.type}${unplayable}${selected}${statik}" style="${rot}" ${click}>
    <div class="cost">${def.cost}</div>${simmer}
    <div class="cname">${esc(def.name)}${card.up ? "+" : ""}</div>
    <div class="ctype">${def.type}${cardFx(card).exhaust ? " · exhaust" : ""}</div>
    <div class="cart">${def.icon}</div>
    <div class="ctext">${cardText(card)}</div>
    ${opts.key ? `<div class="keyhint">${opts.key}</div>` : ""}
    ${opts.price !== undefined ? `<div class="price">🪙 ${opts.price}</div>` : ""}
  </div>`;
}
function fighterHTML(enemy, idx) {
  const c = G.combat;
  const targetable = G.selected >= 0 && enemy.hp > 0;
  const m = intentOf(enemy);
  const badges = [
    `<span class="badge intent${m.kind === "atk" ? " danger" : ""}" title="Next move">${intentText(enemy)}</span>`,
    enemy.block ? `<span class="badge block">🛡 ${enemy.block}</span>` : "",
    enemy.burn ? `<span class="badge burn">🔥 Burn ${enemy.burn}</span>` : "",
    enemy.seasoned ? `<span class="badge">🧂 Seasoned ${enemy.seasoned}</span>` : "",
    enemy.full ? `<span class="badge">😮‍💨 Full ${enemy.full}</span>` : "",
    enemy.umami ? `<span class="badge">💪 +${enemy.umami}</span>` : "",
  ].join("");
  return `<div class="fighter${targetable ? " targetable" : ""}${enemy.flash ? " hit" : ""}"
      style="right:${4 + idx * 19}%" ${targetable ? `onclick="SOUP.clickEnemy(${idx})"` : ""}>
    <div class="badges">${badges}</div>
    <div class="art">${artSVG(enemy.art)}</div>
    <div class="name">${esc(enemy.name)}</div>
    <div class="hpbar"><div class="fill" style="width:${clamp(enemy.hp / enemy.maxHp * 100, 0, 100)}%"></div>
      <div class="hptext">❤ ${Math.max(0, enemy.hp)}/${enemy.maxHp}</div></div>
  </div>`;
}
function renderCombat() {
  const c = G.combat;
  const hand = c.hand.map((card, i) => {
    const def = CARDS[card.id];
    const rot = (i - (c.hand.length - 1) / 2) * 3.2;
    return cardHTML(card, {
      rot, key: i + 1, selected: G.selected === i,
      unplayable: def.cost > c.energy,
      onclick: `SOUP.clickCard(${i})`,
    });
  }).join("");
  const playerBadges = [
    c.block ? `<span class="badge block">🛡 Steam ${c.block}</span>` : "",
    c.umami ? `<span class="badge">💥 Umami +${c.umami}</span>` : "",
    c.playerBurn ? `<span class="badge burn">🔥 Burn ${c.playerBurn}</span>` : "",
    c.playerFull ? `<span class="badge">😮‍💨 Full ${c.playerFull}</span>` : "",
    c.playerSeasoned ? `<span class="badge">🧂 Seasoned ${c.playerSeasoned}</span>` : "",
    c.powers.slow ? `<span class="badge">⏳ Slow Cooker</span>` : "",
    c.powers.lid ? `<span class="badge">🎩 Pressure Lid</span>` : "",
  ].join("");
  const ladles = "🥄".repeat(c.energy) + "<span style='opacity:.25'>" + "🥄".repeat(Math.max(0, 3 - c.energy)) + "</span>";
  return `${topbar()}
  <div class="arena">
    ${G.banner ? `<div class="banner">${G.banner}</div>` : ""}
    <div class="log">${G.log.map(l => `<div>${esc(l)}</div>`).join("")}</div>
    <div class="fighter" style="left:3%">
      <div class="badges">${playerBadges}</div>
      <div class="art">${artSVG("cart")}</div>
      <div class="name">You &amp; the Cart</div>
      <div class="hpbar"><div class="fill" style="width:${clamp(G.hp / G.maxHp * 100, 0, 100)}%"></div>
        <div class="hptext">❤ ${G.hp}/${G.maxHp}</div></div>
    </div>
    ${c.enemies.map((e, i) => e.hp > 0 ? fighterHTML(e, i) : "").join("")}
  </div>
  <div class="handbar">
    <div class="energy">
      <div class="ladles">${ladles}</div>
      <div class="enum">${c.energy}/3</div>
      <div class="elabel">LADLES · ENERGY</div>
    </div>
    <div class="piles">
      <div class="pile">🂠 ${c.drawPile.length}<small>DRAW PILE</small></div>
      <div class="pile">♻ ${c.discard.length}<small>DISCARD</small></div>
    </div>
    <div class="hand">${hand}</div>
    <div class="endturn">
      <button class="btn teal" onclick="SOUP.endTurn()" ${G.busy ? "disabled" : ""}>End Turn ♨</button>
      <div class="hint">held cards SIMMER +${simmerBonus()}<br>3rd simmer = boil over!<br>keys 1–${c.hand.length} · Space = end</div>
    </div>
  </div>`;
}
function renderMap() {
  const reach = reachableIds();
  let paths = "";
  for (const floor of G.map) for (const n of floor) for (const tId of n.next) {
    const t = nodeById(tId);
    const hot = reach.includes(tId) && n.id === G.nodeId;
    paths += `<line x1="${n.x}%" y1="${n.y}%" x2="${t.x}%" y2="${t.y}%"
      stroke="${hot ? "#7ef0c9" : "rgba(255,217,138,.4)"}" stroke-width="${hot ? 4 : 2.5}"
      stroke-dasharray="7 6" stroke-linecap="round"/>`;
  }
  const nodes = G.map.flat().map(n => {
    const t = NODE_TYPES[n.type];
    const cls = ["node", n.type === "boss" ? "boss" : "",
      n.done && n.id !== G.nodeId ? "done" : "",
      n.id === G.nodeId ? "here" : "",
      reach.includes(n.id) ? "open" : ""].join(" ");
    return `<div class="${cls}" style="left:${n.x}%;top:${n.y}%"
      ${reach.includes(n.id) ? `onclick="SOUP.enterNode('${n.id}')"` : ""}>
      <span>${n.id === G.nodeId ? "🍲" : t.icon}</span><span class="nlabel">${t.label}</span></div>`;
  }).join("");
  return `${topbar()}
  <div class="map-wrap">
    <div class="map-title">🌙 The Night Market Alleys</div>
    <div class="map-sub">${G.nodeId ? "Choose your next stop — the Inspector waits at dawn, top of the map." : "Pick a stall to begin tonight's run."}</div>
    <div class="map-board">
      <svg class="paths">${paths}</svg>${nodes}
    </div>
    <div class="map-legend panel">
      🍜 Stall battle · ⭐ Food Critic (elite) · 🍵 Tea break (heal/upgrade)<br>
      🏮 Spice shop · ❓ Alley event · 📋 The Health Inspector (boss)
    </div>
  </div>`;
}
function renderTitle() {
  return `<div class="screen">
  <div class="title-wrap">
    <div class="game-title">MIDNIGHT<br><span class="cart-word">SOUP CART</span> 🍲</div>
    <div class="tagline">A roguelike deckbuilder: push the last soup cart through a haunted
      night market, serve the hungry spirits — and face the Health Inspector at dawn.</div>
    <div class="panel title-card">
      🃏 Build your <b>deck</b> of recipe cards · 🥄 spend <b>ladles</b> (energy) each turn ·
      👻 read enemy <b>intents</b> · 🗺️ climb the branching <b>map of alleys</b>.<br>
      ♨ <b>The twist — SIMMER:</b> cards you don't play stay in hand and grow
      <b>+2 stronger</b> every turn. But let one simmer a <b>third turn</b> and it
      <b>boils over</b>: lost, and you take 2 damage. Hold for power, or serve now?
    </div>
    <div class="title-row">
      <button class="btn" onclick="SOUP.newRun()">▶ Start tonight's run</button>
      <button class="btn ghost" onclick="SOUP.newRunSeed()">🎲 Random seed</button>
    </div>
    <div class="seed-note">seed ${G.seed} · share it with ?seed=${G.seed} · keyboard: 1–8 play card, Space end turn, M mute</div>
  </div></div>`;
}
function renderChoice(inner) {
  return `${topbar()}<div class="choice-wrap">${inner}</div>`;
}
function renderReward() {
  const r = G.reward;
  const keep = r.keepsake
    ? `<div class="choice-sub">⭐ Elite keepsake: <b>${KEEPSAKES[r.keepsake].icon} ${esc(KEEPSAKES[r.keepsake].name)}</b> — ${esc(KEEPSAKES[r.keepsake].text)}</div>` : "";
  return renderChoice(`
    <div class="choice-title">★ Served! +${r.coins} 🪙 ★</div>
    <div class="choice-sub">The spirits slurp happily. Add one recipe card to your deck:</div>
    ${keep}
    <div class="cardrow">${r.choices.map((c, i) =>
      cardHTML(c, { static: true, onclick: `SOUP.claimReward(${i})` })).join("")}</div>
    <button class="btn ghost" onclick="SOUP.claimReward(-1)">Skip — keep the deck lean</button>`);
}
function renderShop() {
  const s = G.shop;
  const cards = s.cards.map((item, i) => item.sold
    ? `<div class="card static" style="opacity:.35"><div class="cname">SOLD</div><div class="cart">🏮</div><div class="ctext">Gone to a hungry ghost.</div></div>`
    : cardHTML(item.card, { static: true, price: item.price, onclick: `SOUP.buyCard(${i})` })).join("");
  const keep = s.keepsake && !s.keepsake.sold
    ? `<button class="btn teal" onclick="SOUP.buyKeepsake()" ${G.coins < s.keepsake.price ? "disabled" : ""}>
        ${KEEPSAKES[s.keepsake.id].icon} ${esc(KEEPSAKES[s.keepsake.id].name)} — 🪙 ${s.keepsake.price}<br>
        <small>${esc(KEEPSAKES[s.keepsake.id].text)}</small></button>` : "";
  return renderChoice(`
    <div class="choice-title">🏮 The Spice Shop</div>
    <div class="choice-sub">“Everything must go before dawn, darling.” You have 🪙 ${G.coins}.</div>
    <div class="cardrow">${cards}</div>
    <div class="choice-btns">
      ${keep}
      <button class="btn" onclick="SOUP.buyHeal()" ${s.healed || G.coins < s.healPrice ? "disabled" : ""}>🍵 Herbal tea — heal 18 · 🪙 ${s.healPrice}</button>
      <button class="btn ghost" onclick="SOUP.backToMap()">Leave the shop →</button>
    </div>`);
}
function renderRest() {
  return renderChoice(`
    <div class="choice-title">🍵 Tea Break</div>
    <div class="choice-sub">A quiet corner, a warm cup. The lanterns sway. Choose one:</div>
    <div class="choice-btns">
      <button class="btn" onclick="SOUP.restHeal()">😴 Rest — heal ${Math.round(G.maxHp * 0.3)} HP</button>
      <button class="btn teal" onclick="SOUP.restUpgrade()">⬆ Sharpen a recipe — upgrade a card</button>
    </div>`);
}
function renderUpgrade() {
  const cards = G.deck.map((c, i) => cardHTML(c, {
    static: true, onclick: c.up ? "" : `SOUP.upgradeCard(${i})`,
  })).join("");
  return renderChoice(`
    <div class="choice-title">⬆ Upgrade a card</div>
    <div class="choice-sub">Click a card to make it permanently stronger (+).</div>
    <div class="deckgrid">${cards}</div>`);
}
function renderEvent() {
  const e = G.event;
  const body = e.result
    ? `<div class="panel event-panel"><h3>${esc(e.def.title)}</h3><p>${esc(e.result)}</p></div>
       <button class="btn" onclick="SOUP.backToMap()">Back to the alleys →</button>`
    : `<div class="panel event-panel"><h3>${esc(e.def.title)}</h3><p>${esc(e.def.body)}</p></div>
       <div class="choice-btns">${e.def.choices.map((ch, i) =>
         `<button class="btn ${i ? "teal" : ""}" onclick="SOUP.chooseEvent(${i})"
           ${ch.can && !ch.can() ? "disabled" : ""}>${esc(ch.label)}</button>`).join("")}</div>`;
  return renderChoice(`<div class="choice-title">❓ Alley Encounter</div>${body}`);
}
function renderEnd(victory) {
  const s = G.stats;
  return renderChoice(`
    <div class="choice-title">${victory ? "★ DAWN. APPROVED. ★" : "💀 The cart goes cold…"}</div>
    <div class="choice-sub">${victory
      ? "The Health Inspector tastes the broth, pauses… and stamps your permit APPROVED. The night market cheers. Soup for everyone!"
      : "The spirits finish the last bowl without you. But tomorrow night, the cart rolls again."}</div>
    <div class="stats">
      <div class="panel stat"><div class="num">${s.battles}</div><div class="lab">BATTLES WON</div></div>
      <div class="panel stat"><div class="num">${s.served}</div><div class="lab">SPIRITS SERVED</div></div>
      <div class="panel stat"><div class="num">${s.cardsPlayed}</div><div class="lab">CARDS PLAYED</div></div>
      <div class="panel stat"><div class="num">${s.simmered}</div><div class="lab">SIMMERS</div></div>
      <div class="panel stat"><div class="num">${G.deck.length}</div><div class="lab">DECK SIZE</div></div>
    </div>
    <button class="btn" onclick="SOUP.newRun()">▶ Roll the cart again</button>`);
}
function renderDeckView() {
  const cards = G.deck.map(c => cardHTML(c, { static: true })).join("");
  return renderChoice(`
    <div class="choice-title">🂠 Your deck (${G.deck.length})</div>
    <div class="deckgrid">${cards}</div>
    <button class="btn" onclick="SOUP.closeDeck()">← Back</button>`);
}
let deckReturn = "map";
function render() {
  const app = $("#app");
  let inner = "";
  if (G.screen === "title") inner = renderTitle();
  else if (G.screen === "map") inner = renderMap();
  else if (G.screen === "combat") inner = renderCombat();
  else if (G.screen === "reward") inner = renderReward();
  else if (G.screen === "shop") inner = renderShop();
  else if (G.screen === "rest") inner = renderRest();
  else if (G.screen === "upgrade") inner = renderUpgrade();
  else if (G.screen === "event") inner = renderEvent();
  else if (G.screen === "victory") inner = renderEnd(true);
  else if (G.screen === "gameover") inner = renderEnd(false);
  else if (G.screen === "deck") inner = renderDeckView();
  app.innerHTML = backdrop() +
    (G.screen === "title" ? inner : `<div class="screen">${inner}</div>`) +
    (G.toast ? `<div class="toast panel">${esc(G.toast)}</div>` : "");
  if (G.combat) for (const e of G.combat.enemies) e.flash = false;
}

/* ============================== actions ============================== */
window.SOUP = {
  state: G,
  newRun() { startRun(G.seed || 1); },
  newRunSeed() { startRun(Math.floor(Math.random() * 900000) + 1000); },
  enterNode, endTurn, claimReward, buyCard, buyKeepsake, buyHeal,
  restHeal, restUpgrade, upgradeCard, chooseEvent, backToMap,
  clickCard(i) {
    const c = G.combat;
    if (!c || G.busy) return;
    if (G.selected === i) { G.selected = -1; render(); return; }
    playCard(i);
  },
  clickEnemy(idx) {
    if (G.selected >= 0) playCard(G.selected, idx);
  },
  toggleMute() { muted = !muted; render(); },
  showDeck() {
    if (G.screen === "deck" || G.screen === "title") return;
    deckReturn = G.screen;
    G.screen = "deck";
    render();
  },
  closeDeck() { G.screen = deckReturn; render(); },
};
document.addEventListener("keydown", e => {
  if (e.key === "m" || e.key === "M") { muted = !muted; render(); return; }
  if (G.screen === "title" && (e.key === "Enter" || e.key === " ")) { startRun(G.seed || 1); return; }
  if (G.screen !== "combat" || G.busy) return;
  if (e.key === " " || e.key === "Enter") { e.preventDefault(); endTurn(); }
  else if (e.key === "Escape") { G.selected = -1; render(); }
  else {
    const n = parseInt(e.key, 10);
    if (n >= 1 && n <= G.combat.hand.length) SOUP.clickCard(n - 1);
  }
});

/* ============================== screenshot staging ==============================
   ?shot=1..4 builds a real mid-run state with the game's own code so
   screenshots/ are honest renders: 1 combat + simmer, 2 the map,
   3 card reward, 4 the boss. */
function stageShot(n) {
  startRun(20261213);
  G.keepsakes = ["chipped_bowl", "iron_ladle", "chili_charm"];
  G.coins = 143;
  G.deck.push(newCard("chili_oil"), newCard("cleaver", true), newCard("steam_veil"),
    newCard("umami_bomb"), newCard("pepper_storm"), newCard("stockpot_guard"));
  if (n === 2) {
    G.floor = 3;
    for (let f = 0; f <= 3; f++) G.map[f][0].done = true;
    G.nodeId = G.map[3][0].id;
    G.hp = 54;
    G.screen = "map";
    render();
    return;
  }
  if (n === 3) {
    G.floor = 4; G.hp = 58;
    G.reward = {
      coins: 27, keepsake: null,
      choices: [newCard("midnight_special"), newCard("slow_cooker"), newCard("golden_ladle")],
    };
    G.screen = "reward";
    render();
    return;
  }
  if (n === 4) {
    G.floor = 9; G.hp = 41;
    G.keepsakes.push("silk_apron", "lucky_cat");
    startCombat(["health_inspector"], true);
    const c = G.combat;
    c.enemies[0].hp = 67;
    c.enemies[0].burn = 4; c.enemies[0].seasoned = 2; c.enemies[0].block = 12;
    c.block = 9; c.umami = 2; c.turn = 5; c.energy = 3;
    c.hand = [newCard("cleaver", true), newCard("chili_oil"), newCard("stockpot_guard"),
      newCard("broth_splash"), newCard("pepper_storm")];
    c.hand[0].simmer = 2; c.hand[2].simmer = 1;
    G.log = ["The Inspector cites three violations and raises his clipboard.",
      "♨ Grandma's Cleaver+ has simmered twice: +4 damage.",
      "Serve him something unforgettable."];
    render();
    return;
  }
  // shot 1: early combat, simmer on show
  G.floor = 2; G.hp = 63;
  startCombat(["hungry_ghost", "alley_cat"], false);
  const c = G.combat;
  c.enemies[0].hp = 21; c.enemies[0].burn = 3;
  c.enemies[1].hp = 26;
  c.block = 5; c.turn = 3; c.energy = 2;
  c.hand = [newCard("ladle_whack"), newCard("chili_oil"), newCard("pot_lid"),
    newCard("noodle_whip"), newCard("second_helping")];
  c.hand[0].simmer = 2; c.hand[3].simmer = 1;
  G.log = ["♨ Ladle Whack simmered ×2 — now deals 11!",
    "The Hungry Ghost is about to nibble. The cat eyes your coins.",
    "Hold cards to simmer them stronger. 3rd simmer boils over!"];
  render();
}

/* ============================== init ============================== */
G.seed = parseInt(params.get("seed") || "20261213", 10) || 20261213;
const shot = parseInt(params.get("shot") || "0", 10);
if (shot >= 1 && shot <= 4) stageShot(shot);
else render();
