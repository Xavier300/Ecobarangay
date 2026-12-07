import fontUrl from "../../node_modules/@expo-google-fonts/material-symbols/400Regular/MaterialSymbols_400Regular.ttf?url";
export const MaterialSymbols_400Regular = fontUrl;
let promise;
export function loadAsync() {
  return (promise ||= new FontFace("MaterialSymbols_400Regular", `url(${fontUrl})`)
    .load()
    .then((font) => document.fonts.add(font)));
}
