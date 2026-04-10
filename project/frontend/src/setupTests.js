import { vi } from "vitest";
import "@testing-library/jest-dom/vitest";

HTMLElement.prototype.scrollIntoView = vi.fn();
