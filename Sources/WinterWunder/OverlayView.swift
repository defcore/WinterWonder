import AppKit
import Metal
import QuartzCore
import SpriteKit

/// Draws one overlay scene with SKRenderer into a Metal layer, paced by the display link of the
/// screen the view is on.
///
/// SKView paces every view by one shared clock. With two screens at different refresh rates (a
/// ProMotion MacBook display next to a 60 Hz external monitor) the scene on the other screen
/// stutters or freezes. NSView.displayLink(target:selector:) follows the screen of its own
/// window, so each overlay is drawn in step with its own display.
final class OverlayView: NSView {
    let scene: SKScene

    private static let device = MTLCreateSystemDefaultDevice()
    private static let queue = device?.makeCommandQueue()

    private let renderer: SKRenderer?
    private var link: CADisplayLink?
    private var fps = 60
    private var metalLayer: CAMetalLayer? { layer as? CAMetalLayer }

    init(frame: CGRect, scene: SKScene) {
        self.scene = scene
        renderer = Self.device.map { SKRenderer(device: $0) }
        super.init(frame: frame)
        wantsLayer = true
        renderer?.scene = scene
        renderer?.ignoresSiblingOrder = true
    }

    required init?(coder: NSCoder) { fatalError("not supported") }

    override func makeBackingLayer() -> CALayer {
        let l = CAMetalLayer()
        l.device = Self.device
        l.pixelFormat = .bgra8Unorm
        l.colorspace = CGColorSpace(name: CGColorSpace.sRGB)
        l.isOpaque = false
        l.framebufferOnly = true
        return l
    }

    override var isOpaque: Bool { false }
    override var acceptsFirstResponder: Bool { true }
    override func acceptsFirstMouse(for event: NSEvent?) -> Bool { true }

    override func resetCursorRects() {
        if MainActor.assumeIsolated({ AppState.shared.decoMode }) { addCursorRect(bounds, cursor: .crosshair) }
    }

    // SKView forwarded these to its scene; do the same.
    override func mouseDown(with event: NSEvent) { scene.mouseDown(with: event) }
    override func mouseDragged(with event: NSEvent) { scene.mouseDragged(with: event) }
    override func mouseUp(with event: NSEvent) { scene.mouseUp(with: event) }
    override func keyDown(with event: NSEvent) { scene.keyDown(with: event) }

    // MARK: Size

    override func viewDidChangeBackingProperties() {
        super.viewDidChangeBackingProperties()
        updateDrawableSize()
    }

    override func setFrameSize(_ newSize: NSSize) {
        super.setFrameSize(newSize)
        updateDrawableSize()
    }

    private func updateDrawableSize() {
        guard let metalLayer else { return }
        let scale = window?.backingScaleFactor ?? NSScreen.main?.backingScaleFactor ?? 2
        metalLayer.contentsScale = scale
        metalLayer.drawableSize = CGSize(width: bounds.width * scale, height: bounds.height * scale)
    }

    // MARK: Frame pacing

    override func viewDidMoveToWindow() {
        super.viewDidMoveToWindow()
        link?.invalidate()
        link = nil
        guard window != nil else { return }
        updateDrawableSize()
        let l = displayLink(target: self, selector: #selector(step(_:)))
        link = l
        applyFrameRate()
        l.add(to: .main, forMode: .common)
    }

    /// Stops drawing; the display link holds a strong reference to the view until then.
    func stop() {
        link?.invalidate()
        link = nil
    }

    var preferredFramesPerSecond: Int {
        get { fps }
        set { fps = newValue; applyFrameRate() }
    }

    private func applyFrameRate() {
        let f = Float(fps)
        link?.preferredFrameRateRange = CAFrameRateRange(minimum: f, maximum: f, preferred: f)
    }

    @objc private func step(_ link: CADisplayLink) {
        guard let renderer, let queue = Self.queue, let metalLayer else { return }
        renderer.update(atTime: link.targetTimestamp)
        let size = metalLayer.drawableSize
        guard size.width > 0, size.height > 0,
              let drawable = metalLayer.nextDrawable(),
              let buffer = queue.makeCommandBuffer() else { return }
        let pass = MTLRenderPassDescriptor()
        pass.colorAttachments[0].texture = drawable.texture
        pass.colorAttachments[0].loadAction = .clear
        pass.colorAttachments[0].clearColor = MTLClearColor(red: 0, green: 0, blue: 0, alpha: 0)
        pass.colorAttachments[0].storeAction = .store
        renderer.render(withViewport: CGRect(origin: .zero, size: size), commandBuffer: buffer, renderPassDescriptor: pass)
        buffer.present(drawable)
        buffer.commit()
    }
}
