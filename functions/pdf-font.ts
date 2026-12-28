import { registerStdFonts } from "pdfkit";
import * as Fonts from "./pdf-font-files";

// The PDF library opens its standard fonts as it loads. In a bundle it can't find those files by itself.
registerStdFonts(...Object.values(Fonts));
