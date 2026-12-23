export const mediaCopy = {
  moments: "Moments partagés", title: "Médias partagés", all: "Tout afficher", photos: "Photos",
  loading: "Chargement des photos...", empty: "Aucune photo partagée", retry: "media.retry",
  error: "Impossible de charger les photos", back: "Retour", previous: "Photo précédente", next: "Photo suivante",
  zoom: "Zoomer", resetZoom: "Réinitialiser le zoom", open: "Ouvrir la photo du {date}",
  more: "Afficher les {count} photos supplémentaires", denied: "Accès aux médias indisponible",
  count: "{count} photo(s)", close: "Fermer", original: "Photo partagée en grand format",
} as const;
export const mediaEnglish = {
  "media.retry": "Retry",
  "Moments partagés": "Shared moments", "Médias partagés": "Shared media", "Tout afficher": "View all",
  "Chargement des photos...": "Loading more photos...", "Aucune photo partagée": "No shared photos yet",
  "Impossible de charger les photos": "Failed to load photos", "Retour": "Back",
  "Photo précédente": "Previous photo", "Photo suivante": "Next photo", "Zoomer": "Zoom in",
  "Réinitialiser le zoom": "Reset zoom", "Ouvrir la photo du {date}": "Open photo shared on {date}",
  "Afficher les {count} photos supplémentaires": "View {count} more photos",
  "Accès aux médias indisponible": "Media access unavailable", "{count} photo(s)": "{count} photo(s)",
};
export const mediaFrench: Record<string, string> = { "media.retry": "Réessayer" };
export function photoCount(count: number, language: string) {
  return new Intl.NumberFormat(language).format(count) + (count === 1 ? " photo" : " photos");
}
