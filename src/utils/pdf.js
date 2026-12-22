// Generación de PDFs. jsPDF y html2canvas pesan ~350 KB, así que se cargan solo
// cuando el usuario genera un PDF y no forman parte de la carga inicial de la app.

export async function loadJsPDF() {
  const { default: jsPDF } = await import('jspdf')
  return jsPDF
}

// Convierte un elemento HTML en un PDF A4 vertical (en varias páginas si hace falta) y lo descarga
export async function exportElementToPdf(element, fileName) {
  const [jsPDF, { default: html2canvas }] = await Promise.all([loadJsPDF(), import('html2canvas-pro')])
  const canvas = await html2canvas(element, { scale: 2, backgroundColor: '#ffffff', useCORS: true })
  const imgData = canvas.toDataURL('image/png')
  const pdf = new jsPDF({ orientation: 'portrait', unit: 'pt', format: 'a4' })
  const pageWidth = pdf.internal.pageSize.getWidth()
  const pageHeight = pdf.internal.pageSize.getHeight()
  const imgHeight = (canvas.height * pageWidth) / canvas.width

  let heightLeft = imgHeight
  pdf.addImage(imgData, 'PNG', 0, 0, pageWidth, imgHeight)
  heightLeft -= pageHeight
  while (heightLeft > 0) {
    pdf.addPage()
    pdf.addImage(imgData, 'PNG', 0, heightLeft - imgHeight, pageWidth, imgHeight)
    heightLeft -= pageHeight
  }
  pdf.save(fileName)
}
