const paths = {
  sell: 'M4 5h2l2 10h9l2-7H7M9 20h.01M17 20h.01',
  products: 'M12 3l8 4v10l-8 4-8-4V7l8-4zM4 7l8 4 8-4M12 11v10',
  stock: 'M4 4h16v5H4zM5 9v11h14V9M10 13h4',
  cash: 'M3 6h18v12H3zM12 9.5a2.5 2.5 0 100 5 2.5 2.5 0 000-5zM6 9v.01M18 15v.01',
  sales: 'M6 3h12v18l-3-2-3 2-3-2-3 2V3zM9 8h6M9 12h6',
  settings: 'M4 7h10M18 7h2M14 5v4h4V5zM4 17h2M10 17h10M6 15v4h4v-4z',
  overview: 'M4 20V10M10 20V4M16 20v-7M22 20H2',
  reports: 'M6 3h9l4 4v14H6zM14 3v5h5M9 13h7M9 17h7',
  collapse: 'M15 6l-6 6 6 6',
  expand: 'M9 6l6 6-6 6',
  search: 'M11 4a7 7 0 100 14 7 7 0 000-14zM20 20l-4-4',
  sun: 'M12 8a4 4 0 100 8 4 4 0 000-8zM12 2v2M12 20v2M2 12h2M20 12h2M5 5l1.5 1.5M17.5 17.5L19 19M19 5l-1.5 1.5M6.5 17.5L5 19',
  moon: 'M20 14.5A8 8 0 119.5 4a6.5 6.5 0 0010.5 10.5z',
  store: 'M4 10v10h16V10M3 10l2-6h14l2 6a3 3 0 01-6 0 3 3 0 01-6 0 3 3 0 01-6 0zM10 20v-5h4v5',
  account: 'M12 4a4 4 0 100 8 4 4 0 000-8zM4 21c1.5-4 4.5-6 8-6s6.5 2 8 6',
  sync: 'M20 7v5h-5M4 17v-5h5M18.5 9A7 7 0 006 8.5M5.5 15A7 7 0 0018 15.5',
  users:
    'M9 5a3.5 3.5 0 100 7 3.5 3.5 0 000-7zM3 20c1-3.5 3-5 6-5s5 1.5 6 5M16 5a3.5 3.5 0 010 7M18 15c1.5.8 2.5 2.5 3 5',
  devices: 'M3 5h13v10H3zM1 19h13M17 9h5v11h-5z',
  language: 'M12 3a9 9 0 100 18 9 9 0 000-18zM3 12h18M12 3c3 3 3 15 0 18M12 3c-3 3-3 15 0 18',
  chevron: 'M9 6l6 6-6 6',
  updown: 'M8 9l4-4 4 4M8 15l4 4 4-4',
  close: 'M6 6l12 12M18 6L6 18',
  signOut: 'M10 4H5v16h5M15 8l4 4-4 4M19 12H9',
  eye: 'M2 12s3.5-7 10-7 10 7 10 7-3.5 7-10 7S2 12 2 12zM12 9a3 3 0 100 6 3 3 0 000-6z',
  eyeOff:
    'M4 4l16 16M9.9 5.2A10 10 0 0112 5c6.5 0 10 7 10 7a17 17 0 01-3 3.9M14 14.2A3 3 0 019.8 10M6.3 6.4C3.5 8.3 2 12 2 12s3.5 7 10 7a10 10 0 004.2-.9',
}

export default function NavIcon({ name }: { name: keyof typeof paths }) {
  return (
    <svg className="nav-icon" viewBox="0 0 24 24" aria-hidden="true">
      <path d={paths[name]} />
    </svg>
  )
}
