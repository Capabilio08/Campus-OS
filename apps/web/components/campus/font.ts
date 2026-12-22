import { Bricolage_Grotesque, Inter } from "next/font/google";

/** Campus OS type: Bricolage Grotesque for page titles, Inter for everything that is read or worked. */
const sans = Inter({ subsets: ["latin"], variable: "--font-campus-sans", display: "swap" });
const serif = Bricolage_Grotesque({ subsets: ["latin"], variable: "--font-campus-serif", display: "swap" });
export const campusFonts = `${sans.variable} ${serif.variable}`;
