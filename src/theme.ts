// Shared by the server layout and the client toggle. The site always opens in light unless the visitor chose dark.
export const THEME_KEY='bm-theme',LANG_KEY='bm-lang';
// Runs in <head> before the first paint (app/layout.tsx), so a saved dark choice never flashes light, and a saved
// English choice sets the page direction before the content switches to English.
export const themeBootScript=`try{var d=document.documentElement;if(localStorage.getItem('${THEME_KEY}')==='dark')d.dataset.theme='dark';if(localStorage.getItem('${LANG_KEY}')==='en'){d.lang='en';d.dir='ltr'}}catch(e){}`;
