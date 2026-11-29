# Abhi-Muvva.github.io

## Update the web CV from a PDF

Run the importer from the repository root with Python 3 and Poppler's
`pdftotext`. Use the text-based CV export with the same dated, two-column
Education and Experience layout as `CV.pdf`.

```sh
python3 scripts/update_cv.py ~/Downloads/Updated-CV.pdf
python3 scripts/update_cv.py ~/Downloads/Updated-CV.pdf --apply
```

The first command previews the changes. The second updates the web CV,
homepage timeline, and shared profile data locally. Commit and push those changes
to publish them. Use `--publish-pdf` with `--apply` to also replace the downloadable
`CV.pdf`. Running the importer with no filename reads the repository's `CV.pdf`.

Entries match by institution, degree or role title, and dates. The importer
updates dates and supported fields on matching entries, adds new entries and
details, and retains website content that was omitted from the PDF. Review
the preview for changed role titles or reworded bullets, which can be interpreted
as new information. Manuscripts, projects, and other site copy remain editorial.

For manual changes to an imported section, edit `scripts/cv-profile.json` and
run the importer again. This data file holds the editorial text and site-only
entries. The marked sections in `cv.html` and `index.html` are generated from it.

## Next experiment

After the mobile Bloch sphere fix is live on GitHub Pages, explore subtle depth
and viewpoint changes in an isolated prototype. Keep the deployed sphere as the
baseline for comparing geometry, controls, and mobile touch behaviour.
