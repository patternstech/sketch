import { DOMParser, XMLSerializer } from '@xmldom/xmldom';
import type { Element as XmlElement, Node as XmlNode } from '@xmldom/xmldom';
import type { Variant } from '../shared/variants';
import type { VariantSvg } from '../shared/contracts';

const SVG_NAMESPACE = 'http://www.w3.org/2000/svg';
const DEFAULT_VIEW_BOX = '0 0 1024 1536';
const VIEW_BOX_PATTERN = /^\s*-?\d+(?:\.\d+)?(?:[\s,]+-?\d+(?:\.\d+)?){3}\s*$/;
const IGNORED_ELEMENTS = new Set(['rect', 'title', 'desc', 'metadata']);

function isElement(node: XmlNode): node is XmlElement {
  return node.nodeType === 1;
}

function getStyleProperty(style: string, property: string): string | null {
  let value: string | null = null;
  for (const declaration of style.split(';')) {
    const separator = declaration.indexOf(':');
    if (
      separator > 0 &&
      declaration.slice(0, separator).trim().toLowerCase() === property
    ) {
      value = declaration.slice(separator + 1).trim();
    }
  }
  return value;
}

function setStyleProperty(style: string, property: string, value: string): string {
  const declarations: string[] = [];
  let replaced = false;

  for (const declaration of style.split(';')) {
    const trimmed = declaration.trim();
    if (!trimmed) {
      continue;
    }

    const separator = trimmed.indexOf(':');
    if (
      separator > 0 &&
      trimmed.slice(0, separator).trim().toLowerCase() === property
    ) {
      if (!replaced) {
        declarations.push(`${trimmed.slice(0, separator).trim()}: ${value}`);
        replaced = true;
      }
      continue;
    }
    declarations.push(trimmed);
  }

  if (!replaced) {
    declarations.push(`${property}: ${value}`);
  }
  return declarations.join('; ');
}

function isNoPaint(value: string): boolean {
  return value.replace(/\s*!important\s*$/i, '').trim().toLowerCase() === 'none';
}

function normalizePlotterGroup(group: XmlElement): void {
  const allowedElements = new Set(['g', 'path']);
  const pending = Array.from(group.childNodes);
  let pathCount = 0;

  while (pending.length > 0) {
    const node = pending.pop();
    if (!node || !isElement(node)) {
      continue;
    }

    const element = node;
    const tagName = element.localName?.toLowerCase();
    if (tagName && IGNORED_ELEMENTS.has(tagName)) {
      element.parentNode?.removeChild(element);
      continue;
    }
    if (!tagName || !allowedElements.has(tagName)) {
      throw new Error(`Unsupported SVG element "${tagName}" in a variant.`);
    }

    for (let index = 0; index < element.attributes.length; index += 1) {
      const attribute = element.attributes.item(index);
      if (!attribute) {
        continue;
      }

      const name = attribute.name.toLowerCase();
      const value = attribute.value.toLowerCase();
      if (name.startsWith('on') || name === 'href' || value.includes('url(')) {
        throw new Error('The generated SVG contains an unsupported or unsafe attribute.');
      }
    }

    if (tagName === 'path') {
      pathCount += 1;
      if (!element.getAttribute('d')) {
        throw new Error('A variant path is missing its path data.');
      }
      const style = element.getAttribute('style');
      const styleStroke = style ? getStyleProperty(style, 'stroke') : null;
      const stroke = styleStroke?.trim() || element.getAttribute('stroke');
      if (!stroke || isNoPaint(stroke)) {
        throw new Error('A variant path is missing its pen stroke.');
      }

      element.setAttribute('fill', 'none');
      if (style !== null) {
        element.setAttribute('style', setStyleProperty(style, 'fill', 'none'));
      }
    }

    pending.push(...Array.from(element.childNodes));
  }

  if (pathCount === 0) {
    throw new Error('A generated variant did not contain any SVG paths.');
  }
}

export function normalizeVariantSvg(source: string, variant: Variant): VariantSvg {
  if (/<!DOCTYPE|<!ENTITY/i.test(source)) {
    throw new Error('The generated SVG contains a forbidden document declaration.');
  }

  const document = new DOMParser().parseFromString(source, 'image/svg+xml');
  const root = document.documentElement;
  if (
    !root ||
    root.namespaceURI !== SVG_NAMESPACE ||
    root.localName?.toLowerCase() !== 'svg'
  ) {
    throw new Error('The AI response was not a valid SVG document.');
  }

  const group = document.createElementNS(SVG_NAMESPACE, 'g');
  group.setAttribute('id', variant.groupId);
  for (const child of Array.from(root.childNodes)) {
    if (isElement(child)) {
      group.appendChild(child.cloneNode(true));
    }
  }
  normalizePlotterGroup(group);

  const declaredViewBox = root.getAttribute('viewBox') ?? '';
  const viewBox = VIEW_BOX_PATTERN.test(declaredViewBox)
    ? declaredViewBox.trim().split(/[\s,]+/).join(' ')
    : DEFAULT_VIEW_BOX;
  const [, , width, height] = viewBox.split(' ');
  const svg = [
    '<svg xmlns="http://www.w3.org/2000/svg"',
    ` width="${width}" height="${height}" viewBox="${viewBox}">`,
    new XMLSerializer().serializeToString(group),
    '</svg>',
  ].join('');

  return { id: variant.id, title: variant.title, svg };
}
