import { MemoryRouter } from "react-router-dom";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { render, screen } from "@testing-library/react";
import { LanguageProvider } from "@/components/LanguageContext";
import NewRequest from "../NewRequest";

vi.mock("framer-motion", () => ({
  motion: {
    div: ({ children }) => <div>{children}</div>
  }
}));

vi.mock("sonner", () => ({
  toast: { success: vi.fn(), error: vi.fn() }
}));

vi.mock("@/api/services/reference-data", () => ({
  listProducers: vi.fn(async () => []),
  listOrchards: vi.fn(async () => []),
  listSpecies: vi.fn(async () => []),
  listVarieties: vi.fn(async () => []),
  listActiveSamplers: vi.fn(async () => []),
  listSampleTypes: vi.fn(async () => [])
}));

vi.mock("@/api/services/sampling-requests", () => ({
  createSamplingRequest: vi.fn(async () => ({}))
}));

function renderWithProviders() {
  const queryClient = new QueryClient();
  return render(
    <MemoryRouter>
      <QueryClientProvider client={queryClient}>
        <LanguageProvider>
          <NewRequest />
        </LanguageProvider>
      </QueryClientProvider>
    </MemoryRouter>
  );
}

describe("NewRequest page i18n", () => {
  beforeEach(() => {
    localStorage.setItem("app-language", "en");
  });

  afterEach(() => {
    localStorage.clear();
  });

  test("renders key labels in English when language is en", async () => {
    renderWithProviders();
    expect(await screen.findByText("New Sampling Request")).toBeInTheDocument();
    expect(screen.getByText("Back to Dashboard")).toBeInTheDocument();
    expect(screen.getByText("Sampling Location")).toBeInTheDocument();
    expect(screen.getByText("Save draft")).toBeInTheDocument();
    expect(screen.getByText("Create request")).toBeInTheDocument();
  });
});
