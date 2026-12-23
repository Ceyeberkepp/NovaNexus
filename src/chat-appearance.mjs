// Chat appearance only; call/meeting defaults are intentionally unchanged.
export const defaultChatTheme='Quartz';
export const chatThemes=Object.freeze({Quartz:'#ffffff',Onyx:'#1e1e1e',Indigo:'#eef2ff',Ruby:'#fff1f2'});
export function resolveChatTheme(value){
 return typeof value==='string'&&Object.prototype.hasOwnProperty.call(chatThemes,value)?value:defaultChatTheme;
}
export function mergeChatAppearance(defaults,saved){
 const preferences=saved&&typeof saved==='object'&&!Array.isArray(saved)?saved:{};
 return {...defaults,...preferences,theme:resolveChatTheme(preferences.theme)};
}
