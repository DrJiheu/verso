export interface Disposable {
    dispose(): void;
    isDisposed?: () => boolean;
}
