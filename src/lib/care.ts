// Stage 16: words that suggest a teen may be hurt, or may hurt themselves. Wide on purpose. The server
// uses the same list (private.sounds_unsafe) to keep the message apart and tell the safety contact;
// here it only brings the helplines forward. tests/unit/care.test.mjs keeps the two the same.
export const UNSAFE = String.raw`(suicid|self[ -]?harm|abus(e|ed|es|ing|ive)\b|molest|groom(ed|ing)\b|raped?\b|rapist|nudes?\b|naked|unsafe\b|not safe\b|in danger\b|kill(ing)? (my ?self|me)\b|(hurt|cut|harm)(ting|ing)? my ?self\b|end (my life|it all)\b|(want|wanna|going) (to )?die\b|dont want to (live|be here|be alive|wake up)\b|(dont|doesnt|didnt) feel safe\b|(hit|hits|hitting|hurt|hurts|hurting|beat|beats|beating|punch|punches|punched|slap|slaps|slapped|chok|chokes|choked|kick|kicks|kicked|threaten|threatens|threatened|touch|touches|touched|touching) me\b|scared (of my|to go home|at home)|run(ning)? away\b)`
const re = new RegExp(String.raw`\b` + UNSAFE)
export const soundsUnsafe = (t: string) => re.test(t.toLowerCase().replace(/['’]/g, ''))
