// Smooth scrolling only for visitors who haven't asked their device to reduce motion. CSS covers scroll-behavior,
// but code that passes behavior:'smooth' explicitly bypasses it, so every such call uses this instead.
export const scrollBehavior=():ScrollBehavior=>
 typeof window!=='undefined'&&window.matchMedia('(prefers-reduced-motion: reduce)').matches?'auto':'smooth';
