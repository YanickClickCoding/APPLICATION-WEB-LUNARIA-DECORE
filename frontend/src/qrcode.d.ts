// Le paquet `qrcode` n'expose pas de types. On déclare juste ce qu'on utilise.
declare module 'qrcode' {
  interface ToDataURLOptions {
    width?: number
    margin?: number
    errorCorrectionLevel?: 'L' | 'M' | 'Q' | 'H'
  }
  const QR: {
    toDataURL(text: string, options?: ToDataURLOptions): Promise<string>
  }
  export default QR
}
