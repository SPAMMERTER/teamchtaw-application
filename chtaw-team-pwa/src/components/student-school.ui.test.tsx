import React from "react";
import { afterEach, expect, it } from "vitest";
import { cleanup, render, screen } from "@testing-library/react";
import { StudentSchool } from "./student-school";
import { usePreferences } from "@/stores/preferences";
import type { User } from "@/types";

afterEach(() => { cleanup(); usePreferences.setState({ language: "fr" }); });

it("shows no school after detachment even when an approved suggestion remains", () => {
  usePreferences.setState({ language: "fr" });
  const user: User = { id: "student", firstName: "Nadia", lastName: "Team", email: "student@test.invalid",
    role: "USER", status: "APPROVED", joinedAt: "2026-01-01", bio: "", establishmentId: null,
    establishment: null, establishmentSuggestion: { id: "suggestion", name: "Ancien lycée", status: "APPROVED" } };
  render(<StudentSchool user={user} />);
  expect(screen.getByText(/Non renseigné/)).toBeTruthy();
  expect(screen.queryByText("Ancien lycée")).toBeNull();
});
