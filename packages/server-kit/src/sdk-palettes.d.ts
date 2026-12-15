type PaletteMode = Record<string, string>;
export declare const palettes: {
  default: string;
  palettes: Record<string, { name: string; light: PaletteMode; dark: PaletteMode }>;
  neutral: { light: PaletteMode; dark: PaletteMode };
  semantic: { light: PaletteMode; dark: PaletteMode };
};
