import { remark } from "remark";
import remarkGfm from "remark-gfm";
import type { Root, Element, ElementContent } from "hast";
import remarkMath from "remark-math";
import remarkRehype from "remark-rehype";
import rehypeSanitize, { defaultSchema } from "rehype-sanitize";
import rehypeKatex from "rehype-katex";
import rehypeStringify from "rehype-stringify";

// Keep table semantics while giving wide tables a keyboard-scrollable container.
function scrollableTables() {
  return (tree: Root) => {
    function wrap(parent: Root | Element) {
      parent.children = parent.children.map(child => {
        if (child.type !== "element") return child;
        wrap(child);
        if (child.tagName !== "table") return child;
        return { type: "element", tagName: "div", properties: { className: ["markdown-table"], tabIndex: 0 }, children: [child] } as Element;
      });
    }
    wrap(tree);
  };
}

const renderer = remark()
  .use(remarkGfm)
  .use(remarkMath)
  .use(remarkRehype)
  // Sanitize user content before KaTeX adds its own MathML, SVG and styles.
  .use(rehypeSanitize, {
    ...defaultSchema,
    attributes: {
      ...defaultSchema.attributes,
      code: [["className", /^language-./, "math-inline", "math-display"]],
    },
  })
  .use(rehypeKatex, { trust: false, strict: "ignore", maxExpand: 1000, maxSize: 20 })
  .use(scrollableTables)
  .use(rehypeStringify);

export async function renderMarkdown(markdown: string) {
  return String(await renderer.process(markdown));
}

/**
 * Chapter HTML for e-books: well-formed XHTML, math as MathML (e-readers have no KaTeX styles), task
 * boxes as characters, and images passed through `image`, which returns their new address or null to
 * keep only the description.
 */
export async function renderForEpub(markdown: string, image: (src: string) => string | null) {
  const adapt = () => (tree: Root) => {
    const walk = (parent: Root | Element) => {
      parent.children = (parent.children as ElementContent[]).flatMap((child): ElementContent[] => {
        if (child.type !== "element") return [child];
        if (child.tagName === "input" && child.properties.type === "checkbox") return [{ type: "text", value: child.properties.checked ? "☑" : "☐" }];
        if (child.tagName === "img") {
          const src = image(String(child.properties.src ?? ""));
          if (!src) return [{ type: "text", value: `[${String(child.properties.alt ?? "")}]` }];
          child.properties.src = src;
        }
        walk(child);
        return [child];
      }) as typeof parent.children;
    };
    walk(tree);
  };
  const xhtml = await remark().use(remarkGfm).use(remarkMath).use(remarkRehype)
    .use(rehypeSanitize, { ...defaultSchema, attributes: { ...defaultSchema.attributes, code: [["className", /^language-./, "math-inline", "math-display"]] } })
    .use(rehypeKatex, { output: "mathml", trust: false, strict: "ignore", maxExpand: 1000, maxSize: 20 })
    .use(adapt).use(rehypeStringify, { closeSelfClosing: true })
    .process(markdown);
  // MathML must name its namespace in XHTML.
  return String(xhtml).replace(/<math(?![^>]*xmlns)/g, '<math xmlns="http://www.w3.org/1998/Math/MathML"');
}
