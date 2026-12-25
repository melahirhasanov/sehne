import { Commissioner, Noto_Serif_Display } from 'next/font/google';

// Hər ikisində ə, ğ, ı, İ, ş və ₼ var. Şrift dəyişəndə əvvəl bunları yoxla.
const display = Noto_Serif_Display({ subsets: ['latin', 'latin-ext'], axes: ['wdth'], variable: '--display' });
const body = Commissioner({ subsets: ['latin', 'latin-ext'], variable: '--body' });

export const fontVariables = `${display.variable} ${body.variable}`;
