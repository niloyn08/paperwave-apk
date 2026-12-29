// The lightweight distribution flips this flag. No build step is needed.
export const bundled = false;
export async function library(file, packagePath) {
  const local = () => import('../vendor/' + file);
  const cdn = () => import('https://cdn.jsdelivr.net/npm/' + packagePath);
  return bundled || !navigator.onLine ? local().catch(cdn) : cdn().catch(local);
}
