'use strict';

function toCsv(rows) {
  if (!rows.length) {
    return '';
  }
  const headers = Object.keys(rows[0]);
  return [
    headers.join(','),
    ...rows.map((row) => headers.map((header) => csvCell(row[header])).join(',')),
  ].join('\n');
}

function csvCell(value) {
  if (value === null || value === undefined) {
    return '';
  }
  return JSON.stringify(String(value));
}

function csvResponse(fileName, rows) {
  return {
    body: toCsv(rows),
    headers: {
      'content-type': 'text/csv; charset=utf-8',
      'content-disposition': `attachment; filename="${fileName}"`,
    },
  };
}

function htmlResponse(html) {
  return {
    body: html,
    headers: {
      'content-type': 'text/html; charset=utf-8',
    },
  };
}

module.exports = {
  csvResponse,
  htmlResponse,
  toCsv,
};

