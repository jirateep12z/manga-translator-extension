import {
  MIN_EMPTY_SLOT_HEIGHT_PX,
  MIN_PAGE_LIST_IMAGES,
  MIN_SIMILAR_CLASS_RATIO
} from '../constants/page-scanner';
import type { LayoutElement } from '../types/page-scanner';

export function IsInside(
  element: LayoutElement,
  ancestor: LayoutElement
): boolean {
  for (
    let current: LayoutElement | null = element;
    current !== null;
    current = current.parentElement
  ) {
    if (current === ancestor) return true;
  }

  return false;
}

export function FindCommonAncestor(
  elements: readonly LayoutElement[]
): LayoutElement | null {
  const [first_element, ...other_elements] = elements;

  for (
    let ancestor = first_element?.parentElement ?? null;
    ancestor !== null;
    ancestor = ancestor.parentElement
  ) {
    const candidate = ancestor;

    if (other_elements.every(element => IsInside(element, candidate))) {
      return candidate;
    }
  }

  return null;
}

export function ListAncestors(element: LayoutElement): LayoutElement[] {
  const ancestors: LayoutElement[] = [];

  for (
    let ancestor = element.parentElement;
    ancestor !== null;
    ancestor = ancestor.parentElement
  ) {
    ancestors.push(ancestor);
  }

  return ancestors;
}

export function FindPageList(
  images: readonly LayoutElement[]
): LayoutElement | null {
  if (images.length < MIN_PAGE_LIST_IMAGES) return null;

  const image_counts = new Map<LayoutElement, number>();
  let page_list: LayoutElement | null = null;
  let page_list_depth = -1;

  for (const image of images) {
    const ancestors = ListAncestors(image);

    for (const [index, ancestor] of ancestors.entries()) {
      const image_count = (image_counts.get(ancestor) ?? 0) + 1;
      const depth = ancestors.length - index;

      image_counts.set(ancestor, image_count);

      if (image_count * 2 > images.length && depth > page_list_depth) {
        page_list = ancestor;
        page_list_depth = depth;
      }
    }
  }

  return page_list;
}

function HasSiblingWithSameTag(element: LayoutElement): boolean {
  return Array.from(element.parentElement?.children ?? []).some(
    sibling => sibling !== element && sibling.tagName === element.tagName
  );
}

export function FindSlot(
  image: LayoutElement,
  page_list: LayoutElement
): LayoutElement | null {
  for (
    let element: LayoutElement | null = image;
    element !== null && element !== page_list;
    element = element.parentElement
  ) {
    if (HasSiblingWithSameTag(element)) return element;
  }

  return null;
}

export function IsSimilarElement(
  element: LayoutElement,
  reference: LayoutElement
): boolean {
  const class_names = new Set(Array.from(element.classList));
  const reference_class_names = Array.from(reference.classList);
  const shared_count = reference_class_names.filter(class_name =>
    class_names.has(class_name)
  ).length;

  if (reference_class_names.length === 0 && class_names.size > 0) return false;

  return (
    element.tagName === reference.tagName &&
    shared_count >= MIN_SIMILAR_CLASS_RATIO * reference_class_names.length
  );
}

function ListOccupiedElements(
  known_slots: readonly LayoutElement[]
): ReadonlySet<LayoutElement> {
  const occupied_elements = new Set<LayoutElement>();

  for (const slot of known_slots) {
    for (
      let element: LayoutElement | null = slot;
      element !== null && !occupied_elements.has(element);
      element = element.parentElement
    ) {
      occupied_elements.add(element);
    }
  }

  return occupied_elements;
}

export function ListEmptySlots(
  known_slots: readonly LayoutElement[]
): LayoutElement[] {
  const connected_slots = known_slots.filter(slot => slot.isConnected);
  const occupied_elements = ListOccupiedElements(connected_slots);
  const reference_by_parent = new Map<LayoutElement, LayoutElement>();

  for (const slot of connected_slots) {
    if (slot.parentElement && !reference_by_parent.has(slot.parentElement)) {
      reference_by_parent.set(slot.parentElement, slot);
    }
  }

  return [...reference_by_parent].flatMap(([parent, reference]) =>
    Array.from(parent.children).filter(
      child =>
        !occupied_elements.has(child) &&
        IsSimilarElement(child, reference) &&
        child.getBoundingClientRect().height >= MIN_EMPTY_SLOT_HEIGHT_PX
    )
  );
}
