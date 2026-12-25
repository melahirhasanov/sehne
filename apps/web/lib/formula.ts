/** "$x^2$" formuladır, "5$ və 10$" deyil: işarənin içində boşluq, əvvəlində hərf və rəqəm, arxasında rəqəm olmur. */
const FORMULA = /(?<![\p{L}\d])\$(?!\s)([^$\n]+?)(?<!\s)\$(?!\d)/u;
export const hasFormula = (text: string) => FORMULA.test(text);
/** Tək nömrəli hissələr formuladır. */
export const splitFormula = (text: string) => text.split(new RegExp(FORMULA, 'gu'));
