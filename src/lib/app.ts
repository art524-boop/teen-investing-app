// The app's name lives in one place: app.config.json at the top of the repo. The build puts it
// here, in the page title and manifest (vite.config.ts), the push service worker and the legal
// documents ({{app_name}} in their text). Change it there and rebuild.
export const APP_NAME: string = __APP_NAME__

/** Puts the app name into text that holds the {{app_name}} placeholder (legal documents). */
export const withAppName = (text: string) => text.replaceAll('{{app_name}}', APP_NAME)

/** False until a licence is in place ("licensed" in app.config.json, the one switch). While it is false, public
 *  pages, sign-up and every money screen carry EXAMPLE_LINE, and no screen says that real money has moved.
 *  `_shared/licensed.ts` says the same for emails; a unit test keeps the two together. */
export const LICENSED: boolean = __LICENSED__
export const EXAMPLE_LINE = 'Example prices. No real money moves yet.'
const MONEY = /^\/(parent(\/(invest|open|activity|statements|documents|teen-view|account\/(investing|own-name|close))(\/.*)?)?|teen\/(money(\/.*)?|me\/(own-name|levels)))$/
/** Does this address show money? Its screen carries the line. */
export const showsMoney = (path: string) => !LICENSED && MONEY.test(path)
