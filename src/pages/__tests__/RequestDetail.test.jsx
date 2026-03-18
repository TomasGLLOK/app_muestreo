import { MemoryRouter } from "react-router-dom";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { render, screen } from "@testing-library/react";
import { LanguageProvider } from "@/components/LanguageContext";
import RequestDetail from "../RequestDetail";

vi.mock("@/api/services/sampling-requests", () => ({
  deleteSamplingRequest: vi.fn(),
  getSamplingRequestById: vi.fn(async () => ({
    id: "req-123",
    request_number: "SOL-TEST",
    status: "draft",
    csg_code: "CSG-001",
    orchard_name: "",
    sampler_name: "",
    scheduled_date: null,
    notes: ""
  })),
  reassignSamplingRequestSampler: vi.fn()
}));

vi.mock("react-router-dom", async () => {
  const actual = await vi.importActual("react-router-dom");
  return {
    ...actual,
    useSearchParams: () => [new URLSearchParams("id=req-123")]
  };
});

function renderWithProviders() {
  const queryClient = new QueryClient();
  return render(
    <MemoryRouter>
      <QueryClientProvider client={queryClient}>
        <LanguageProvider>
          <RequestDetail />
        </LanguageProvider>
      </QueryClientProvider>
    </MemoryRouter>
  );
}

describe("RequestDetail page i18n", () => {
  beforeEach(() => {
    localStorage.setItem("app-language", "en");
  });

  afterEach(() => {
    localStorage.clear();
  });

  test("renders translated fallback texts in English", async () => {
    renderWithProviders();
    expect(await screen.findByText("Back to Dashboard")).toBeInTheDocument();
    expect(screen.getByText("SOL-TEST")).toBeInTheDocument();
    expect(screen.getByText("Draft")).toBeInTheDocument();
    expect(screen.getByText(/CSG-001 - No orchard/i)).toBeInTheDocument();
    expect(screen.getByText("Unassigned")).toBeInTheDocument();
    expect(screen.getByText("No date")).toBeInTheDocument();
  });
});
