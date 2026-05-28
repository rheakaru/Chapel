import React from 'react';

const FORMATS = {
  books: {
    title: 'Books CSV Format',
    description: 'Upload a CSV file with your book data. Chapel will match each book against Open Library to fetch cover art, genres, and metadata.',
    columns: [
      { name: 'Title', required: true, example: 'Love In The Time Of Cholera', description: 'The book title (column 4 in your file)' },
      { name: 'Author', required: false, example: 'Gabriel Garcia Marquez', description: 'Author name (column 2)' },
      { name: 'Review/Notes', required: false, example: 'Beautiful prose about love and aging...', description: 'Your thoughts on the book (column 7 — the "Tags" column in the header is actually used for reviews)' },
      { name: 'Cover URL', required: false, example: 'http://books.google.com/...', description: 'Image URL for the cover (column 3)' },
      { name: 'Year', required: false, example: '1985', description: 'Year of publication (column "Year of Publication")' },
    ],
    notes: [
      'The first row is treated as a header and skipped.',
      'Books already in your library (matched by title) are skipped.',
      'If a book has no review but the CSV has one, the review will be added.',
      'After import, you can click "Fetch all details" on the library page to fill in covers and metadata.',
    ],
  },
  quotes: {
    title: 'Quotes Spreadsheet Format',
    description: 'Upload an .xlsx or .csv file with quotes. Column A is the quote text, Column B is the source or link.',
    columns: [
      { name: 'Column A: Quote', required: true, example: '"Every touch is a modified blow."', description: 'The quote text' },
      { name: 'Column B: Source', required: false, example: 'https://aeon.co/... or Anne Carson', description: 'Either a URL (will show as a clickable source chip) or plain text attribution' },
    ],
    notes: [
      'If Column B contains a URL, Chapel fetches the page title and favicon automatically.',
      'Duplicate quotes (matched by text) are skipped.',
      'The first row is skipped if it looks like a header (contains "quote").',
    ],
  },
  artworks: {
    title: 'Artwork Upload',
    description: 'Select multiple photos from your camera roll or drag & drop from Finder. Chapel converts HEIC files automatically.',
    columns: [],
    notes: [
      'Select multiple images at once — each becomes its own artwork node.',
      'iPhone photo captions are auto-extracted when embedded in the file.',
      'On the grouping step, click multiple photos to select them, then "Group selected" to merge into one node.',
      'Images are uploaded without AI identification — use "Fetch all details" later to have Claude identify each artwork.',
      'Supported formats: JPEG, PNG, HEIC/HEIF, WebP.',
    ],
  },
};

export default function FormatHelp({ format, onClose }) {
  const info = FORMATS[format];
  if (!info) return null;

  return (
    <>
      <div className="modal-backdrop" onClick={onClose} />
      <div className="modal-content">
        <button className="modal-close" onClick={onClose}>×</button>
        <h2 className="modal-title">{info.title}</h2>
        <p className="modal-desc">{info.description}</p>

        {info.columns.length > 0 && (
          <>
            <div className="modal-section-title">Columns</div>
            <table className="modal-table">
              <thead>
                <tr>
                  <th>Column</th>
                  <th>Required</th>
                  <th>Example</th>
                </tr>
              </thead>
              <tbody>
                {info.columns.map(col => (
                  <tr key={col.name}>
                    <td>
                      <strong>{col.name}</strong>
                      <div className="modal-col-desc">{col.description}</div>
                    </td>
                    <td>{col.required ? 'Yes' : 'No'}</td>
                    <td className="modal-example">{col.example}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </>
        )}

        {info.notes.length > 0 && (
          <>
            <div className="modal-section-title">Notes</div>
            <ul className="modal-notes">
              {info.notes.map((note, i) => (
                <li key={i}>{note}</li>
              ))}
            </ul>
          </>
        )}
      </div>
    </>
  );
}
