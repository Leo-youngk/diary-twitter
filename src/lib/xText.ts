// X counts characters by "weight", not by length: most CJK characters and emoji
// weigh 2. This account has X Premium; Buffer supports long posts.

export const X_MAX_WEIGHT = 25_000;

const URL_WEIGHT = 23;
const URL_PATTERN = /https?:\/\/\S+/g;

function charWeight(codePoint: number): number {
  if (
    codePoint <= 4351
    || (codePoint >= 8192 && codePoint <= 8205)
    || (codePoint >= 8208 && codePoint <= 8223)
    || (codePoint >= 8242 && codePoint <= 8247)
  ) return 1;
  return 2;
}

export function xWeightedLength(text: string): number {
  let total = 0;
  const withoutUrls = text.replace(URL_PATTERN, () => {
    total += URL_WEIGHT;
    return '';
  });
  for (let i = 0; i < withoutUrls.length; ) {
    const cp = withoutUrls.codePointAt(i)!;
    total += charWeight(cp);
    i += cp > 0xffff ? 2 : 1;
  }
  return total;
}
