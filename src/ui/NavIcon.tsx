const paths = {
  sell: 'M4 5h2l2 10h9l2-7H7M9 20h.01M17 20h.01',
  products: 'M12 3l8 4v10l-8 4-8-4V7l8-4zM4 7l8 4 8-4M12 11v10',
  stock: 'M4 4h16v5H4zM5 9v11h14V9M10 13h4',
  sales: 'M6 3h12v18l-3-2-3 2-3-2-3 2V3zM9 8h6M9 12h6',
  settings:
    'M4 7h10M18 7h2M14 5v4h4V5zM4 17h2M10 17h10M6 15v4h4v-4z',
  overview: 'M4 20V10M10 20V4M16 20v-7M22 20H2',
  reports: 'M6 3h9l4 4v14H6zM14 3v5h5M9 13h7M9 17h7',
  collapse: 'M4 4h16v16H4zM10 4v16M17 9l-3 3 3 3',
  expand: 'M4 4h16v16H4zM10 4v16M14 9l3 3-3 3',
  signOut: 'M10 4H5v16h5M15 8l4 4-4 4M19 12H9',
}

export default function NavIcon({ name }: { name: keyof typeof paths }) {
  return (
    <svg className="nav-icon" viewBox="0 0 24 24" aria-hidden="true">
      <path d={paths[name]} />
    </svg>
  )
}
