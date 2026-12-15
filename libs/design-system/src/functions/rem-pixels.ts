// One rem in pixels, for turning a measured pixel length into rem: a drag's delta, a panel's width, a text area's
// content height. Lengths written back in rem keep pixel values out of the style sheets and follow the reader's font size
export function remPixels(): number {
  return Number.parseFloat(getComputedStyle(document.documentElement).fontSize);
}
