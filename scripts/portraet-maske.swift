// Grundmaske einer Person mit Apple Vision (lokal, nichts wird hochgeladen).
// Aufruf: swift scripts/portraet-maske.swift bild.jpg maske.png
// Ausgabe: Graustufenbild in Originalgrösse, weiss = Figur.
import CoreImage
import Foundation
import Vision

let arg = CommandLine.arguments
let quelle = URL(fileURLWithPath: arg[1])
let anfrage = VNGenerateForegroundInstanceMaskRequest()
let handler = VNImageRequestHandler(url: quelle, options: [:])
try handler.perform([anfrage])
guard let r = anfrage.results?.first else { fatalError("keine Figur gefunden") }
let maske = CIImage(cvPixelBuffer: try r.generateScaledMaskForImage(forInstances: r.allInstances, from: handler))
try CIContext().writePNGRepresentation(
	of: maske, to: URL(fileURLWithPath: arg[2]), format: .L8, colorSpace: CGColorSpace(name: CGColorSpace.linearGray)!)
