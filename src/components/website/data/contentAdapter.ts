import type {
  BookingSubmissionPayload,
  BookingSubmissionResult,
  EnquirySubmissionPayload,
  EnquirySubmissionResult,
  WebsiteContent,
} from "../types/cms";
import { mockWebsiteContent } from "./mockContent";

/**
 * Isolated CMS & Backend Data Adapter Seam.
 *
 * No API endpoints, authentication rules, or database schemas are assumed here.
 * Once the backend and Admin CMS contracts are agreed, replace `activeAdapter`
 * below with a real adapter implementing `CmsDataAdapter`.
 */
export interface CmsDataAdapter {
  readonly mode: "mock" | "cms";
  getWebsiteContent: () => Promise<WebsiteContent>;
  submitBooking: (
    payload: BookingSubmissionPayload,
  ) => Promise<BookingSubmissionResult>;
}

const mockCmsAdapter: CmsDataAdapter = {
  mode: "mock",

  async getWebsiteContent(): Promise<WebsiteContent> {
    return mockWebsiteContent;
  },

  async submitBooking(
    payload: BookingSubmissionPayload,
  ): Promise<BookingSubmissionResult> {
    // Frontend preview only — does NOT perform network requests or database writes.
    const suffix = String(Date.now()).slice(-5);
    const initials = payload.fullName.trim().slice(0, 2).toUpperCase() || "KC";

    return {
      status: "submitted_mock",
      referenceCode: `KC-${initials}-${suffix}`,
      message:
        "Thank you. Your consultation request has been captured in frontend preview mode. Live submission will be connected once the backend API is ready.",
    };
  },
};

const activeAdapter: CmsDataAdapter = mockCmsAdapter;

export function getDataAdapterMode(): CmsDataAdapter["mode"] {
  return activeAdapter.mode;
}

export async function getWebsiteContent(): Promise<WebsiteContent> {
  return activeAdapter.getWebsiteContent();
}

export async function getHomepageContent(): Promise<WebsiteContent> {
  return activeAdapter.getWebsiteContent();
}

export async function submitBooking(
  payload: BookingSubmissionPayload,
): Promise<BookingSubmissionResult> {
  return activeAdapter.submitBooking(payload);
}

/**
 * Legacy helper preserved for EnquirySection.tsx compatibility.
 */
export async function submitEnquiry(
  payload: EnquirySubmissionPayload,
): Promise<EnquirySubmissionResult> {
  const suffix = String(Date.now()).slice(-5);
  const initials = payload.fullName.trim().slice(0, 2).toUpperCase() || "KC";
  return {
    status: "submitted_mock",
    referenceCode: `KC-${initials}-${suffix}`,
    message:
      "Thank you. Your enquiry has been captured in frontend preview mode.",
  };
}
