/* Lignes, types d'arrêt et causes.
   Le code d'arrêt d'une fiche papier se garde tel quel (aucune liste imposée). */
const codeKey=s=>String(s||"").trim().toUpperCase();

/* Les lignes : nom (tel qu'il est enregistré), couleur (définie dans style.css).
   L'ordre ici est l'ordre d'affichage partout. */
const LIGNES=[
  {nom:"Kosme",    col:"var(--kosme)",  soft:"var(--kosme-soft)"},
  {nom:"Sidel",    col:"var(--sidel)",  soft:"var(--sidel-soft)"},
  {nom:"Elopak",   col:"var(--elopak)", soft:"var(--elopak-soft)"},
  {nom:"Combi",    col:"var(--combi)",  soft:"var(--combi-soft)"},
  {nom:"A3 Speed", col:"var(--a3)",     soft:"var(--a3-soft)"}];
const LIGNE=Object.fromEntries(LIGNES.map(l=>[l.nom,l]));
const NOMS=LIGNES.map(l=>l.nom);

/* Types d'arrêt proposés dans la fiche ; un arrêt sans type apparaît en « Non classé » */
const TYPES_ARRET=["Technique","Qualité","Production","Utilité","Process"];
const NON_CLASSE="Non classé";

/* Causes : au-delà de cette durée (en minutes), c'est un macro-arrêt */
const SEUIL_MACRO=5;
const MICRO="Micro-arrêt", MACRO="Macro-arrêt (> "+SEUIL_MACRO+" min)", CADENCE="Réduction de cadence";
const CAUSES=[MICRO,MACRO,CADENCE];
