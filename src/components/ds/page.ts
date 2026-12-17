import { useLayoutEffect } from 'react';

/**
 * Marks the document with `<name>-page` while a screen is mounted, so its stylesheet
 * (src/styles/pages/<name>.css, scoped by scripts/scope-css.mjs) applies only there.
 */
export function usePageClass(name: string) {
  useLayoutEffect(() => {
    const cls = `${name}-page`;
    document.documentElement.classList.add(cls);
    return () => document.documentElement.classList.remove(cls);
  }, [name]);
}
