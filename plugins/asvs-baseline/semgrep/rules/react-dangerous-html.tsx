import { useMemo } from "react";
import DOMPurify from "isomorphic-dompurify";
import sanitizeHtml from "sanitize-html";

export function Bad({ html }: { html: string }) {
  // ruleid: react-dangerous-html
  return <div dangerouslySetInnerHTML={{ __html: html }} />;
}

export function Good({ html }: { html: string }) {
  // ok: react-dangerous-html
  return <div dangerouslySetInnerHTML={{ __html: DOMPurify.sanitize(html) }} />;
}

export function GoodVariable({ html }: { html: string }) {
  const clean = DOMPurify.sanitize(html, { USE_PROFILES: { html: true } });
  // ok: react-dangerous-html
  return <article dangerouslySetInnerHTML={{ __html: clean }} />;
}

export function GoodMemo({ html }: { html: string }) {
  const clean = useMemo(() => sanitizeHtml(html), [html]);
  // ok: react-dangerous-html
  return <div dangerouslySetInnerHTML={{ __html: clean }} />;
}

export function BadOtherVariable({ html }: { html: string }) {
  const clean = DOMPurify.sanitize(html);
  void clean;
  // ruleid: react-dangerous-html
  return <div dangerouslySetInnerHTML={{ __html: html }} />;
}

export function BadReassigned({ html }: { html: string }) {
  let out = DOMPurify.sanitize(html);
  out = html;
  // ruleid: react-dangerous-html
  return <div dangerouslySetInnerHTML={{ __html: out }} />;
}

export function Static() {
  // ok: react-dangerous-html
  return <style dangerouslySetInnerHTML={{ __html: "body{margin:0}" }} />;
}
