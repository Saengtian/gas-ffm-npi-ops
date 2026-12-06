/**
 * Tailwind config for the precompiled Styles.html.
 *
 * Apps Script serves Styles.html as-is, so this file plus tools/tailwind.css are
 * the source of truth: `npm run build:css` scans the view sources and regenerates
 * every utility the app names. Add a class to a Part file and rebuild; do not
 * hand-declare it in Index.html or build_local_preview.py.
 *
 * darkMode is 'class' because the app toggles `.dark` on <html>, and the two
 * v4-name utilities below have no v3 scale entry but are used by the views.
 */
module.exports = {
  darkMode: 'class',
  content: [
    './Index.html',
    './Icons.html',
    './Part1_Data.html',
    './Part2_App.html',
    './Part3_ViewsA.html',
    './Part4_ViewsB.html',
    './Part5_Modules.html',
    './Part6_Reports.html'
  ],
  theme: {
    extend: {
      boxShadow: {
        '2xs': '0 1px rgba(0,0,0,.05)',
        xs: '0 1px 2px 0 rgba(0,0,0,.05)'
      },
      borderRadius: {
        xs: '0.125rem'
      },
      opacity: {
        85: '0.85'
      }
    }
  }
};
