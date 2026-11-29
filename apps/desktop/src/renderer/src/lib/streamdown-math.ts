import { createMathPlugin } from '@streamdown/math'

// The default Streamdown math plugin only parses block `$$...$$`.
// Chat responses also use inline `$...$` formulas, so opt into single-dollar
// text math explicitly.
export const mathPlugin = createMathPlugin({ singleDollarTextMath: true })
