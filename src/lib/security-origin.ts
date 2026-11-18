// Shared browser-safe helper. Never import node crypto into a client component.
export function trustedMetaOrigin(origin:string){return ['https://www.facebook.com','https://web.facebook.com','https://business.facebook.com'].includes(origin);}
