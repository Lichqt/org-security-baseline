import DOMPurify from "isomorphic-dompurify";

export function Bad({ html }: { html: string }) {
  // ruleid: react-dangerous-html
  return <div dangerouslySetInnerHTML={{ __html: html }} />;
}

export function Good({ html }: { html: string }) {
  // ok: react-dangerous-html
  return <div dangerouslySetInnerHTML={{ __html: DOMPurify.sanitize(html) }} />;
}

export function Static() {
  // ok: react-dangerous-html
  return <style dangerouslySetInnerHTML={{ __html: "body{margin:0}" }} />;
}
