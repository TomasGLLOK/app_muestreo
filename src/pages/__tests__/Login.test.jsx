import { MemoryRouter } from "react-router-dom";
import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import Login from "../Login";

const mockLogin = vi.fn();
const mockRegister = vi.fn();

vi.mock("@/lib/AuthContext", () => ({
  useAuth: () => ({
    login: mockLogin,
    register: mockRegister,
    isAuthenticated: false,
    isApiMode: true
  })
}));

vi.mock("@/api/services/auth", () => ({
  listPublicOrganizations: vi.fn(async () => [{ id: "org-1", name: "Org Test" }]),
  listPublicCountries: vi.fn(async () => ["Mexico", "Chile"])
}));

describe("Login page", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    localStorage.clear();
  });

  test("toggles language between Spanish and English", async () => {
    render(
      <MemoryRouter>
        <Login />
      </MemoryRouter>
    );

    expect(await screen.findByText("Iniciar sesión")).toBeInTheDocument();
    await userEvent.click(screen.getByRole("button", { name: /Idioma: ES/i }));
    expect(screen.getByRole("button", { name: /Language: EN/i })).toBeInTheDocument();
    expect(screen.getByText("Sign in to access the sampling portal")).toBeInTheDocument();
  });

  test("validates password confirmation when registering", async () => {
    render(
      <MemoryRouter>
        <Login />
      </MemoryRouter>
    );

    await userEvent.click(await screen.findByRole("button", { name: "No tengo cuenta" }));

    const textboxes = screen.getAllByRole("textbox");
    await userEvent.type(textboxes[0], "Usuario Demo");
    await userEvent.type(screen.getByPlaceholderText("Organización"), "Org");
    await userEvent.click(await screen.findByRole("button", { name: "Org Test" }));
    await userEvent.type(screen.getByPlaceholderText("País"), "Mex");
    await userEvent.click(await screen.findByRole("button", { name: "Mexico" }));
    const emailInput = document.querySelector("input[type='email']");
    expect(emailInput).toBeInTheDocument();
    await userEvent.type(emailInput, "demo@test.local");

    const passwords = document.querySelectorAll("input[type='password']");
    expect(passwords).toHaveLength(2);
    await userEvent.type(passwords[0], "Strong123!");
    await userEvent.type(passwords[1], "Strong123?");

    await userEvent.click(screen.getByRole("button", { name: "Crear cuenta" }));

    await waitFor(() => {
      expect(screen.getByText("Las contraseñas no coinciden")).toBeInTheDocument();
    });
    expect(mockRegister).not.toHaveBeenCalled();
  });
});
