// The app's name lives in one place: app.config.json at the top of the repo. The build puts it
// here, in the page title and manifest (vite.config.ts), the push service worker and the legal
// documents ({{app_name}} in their text). Change it there and rebuild.
export const APP_NAME: string = __APP_NAME__

/** Puts the app name into text that holds the {{app_name}} placeholder (legal documents). */
export const withAppName = (text: string) => text.replaceAll('{{app_name}}', APP_NAME)
