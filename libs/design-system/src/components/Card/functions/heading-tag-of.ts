export function headingTagOf(level: 2 | 3 | 4): 'h2' | 'h3' | 'h4' {
  switch (level) {
    case 2:
      return 'h2';
    case 4:
      return 'h4';
    case 3:
      return 'h3';
  }
}
