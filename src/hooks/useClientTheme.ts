import { useEffect } from 'react';
import { useTheme } from '../contexts/ThemeContext';
import { getClientThemeVars, isValidHex } from '../lib/theme';

export function useClientTheme(themeColor?: string | null) {
  const { resolved } = useTheme();

  useEffect(() => {
    if (!themeColor || !isValidHex(themeColor)) return;
    const root = document.documentElement;
    const vars = getClientThemeVars(themeColor, resolved);
    Object.entries(vars).forEach(([k, v]) => root.style.setProperty(k, v));
    root.dataset.clientTheme = '';
    return () => {
      delete root.dataset.clientTheme;
      Object.keys(vars).forEach((k) => root.style.removeProperty(k));
    };
  }, [themeColor, resolved]);
}
