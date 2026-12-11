#define WIN32_LEAN_AND_MEAN
#define _WIN32_WINNT 0x0A00
#include <windows.h>
#include <stdint.h>
#include <stdio.h>
#include <stdlib.h>

#define MESSAGE_BOUNDS (WM_APP + 1)
#define CUT_LIMIT 4

typedef struct Bounds {
    RECT window;
    RECT clip;
    RECT cuts[CUT_LIMIT];
    int count;
} Bounds;

static void place(HWND surface, const Bounds *bounds) {
    const RECT *box = &bounds->window;
    const RECT *clip = &bounds->clip;
    int width = box->right - box->left;
    int height = box->bottom - box->top;
    if (width <= 0 || height <= 0 || IsRectEmpty(clip)) {
        ShowWindow(surface, SW_HIDE);
        return;
    }
    HRGN visible = CreateRectRgn(clip->left, clip->top, clip->right, clip->bottom);
    if (!visible) return;
    for (int i = 0; i < bounds->count; i++) {
        const RECT *cut = &bounds->cuts[i];
        HRGN region = CreateRectRgn(cut->left, cut->top, cut->right, cut->bottom);
        if (region) {
            CombineRgn(visible, visible, region, RGN_DIFF);
            DeleteObject(region);
        }
    }
    if (!SetWindowRgn(surface, visible, TRUE)) DeleteObject(visible);
    SetWindowPos(surface, HWND_TOP, box->left, box->top, width, height, SWP_NOACTIVATE | SWP_SHOWWINDOW);
}

static LRESULT CALLBACK events(HWND surface, UINT message, WPARAM wparam, LPARAM lparam) {
    if (message == MESSAGE_BOUNDS) {
        Bounds *bounds = (Bounds *)lparam;
        place(surface, bounds);
        free(bounds);
        return 0;
    }
    if (message == WM_DESTROY) {
        PostQuitMessage(0);
        return 0;
    }
    return DefWindowProcW(surface, message, wparam, lparam);
}

static DWORD WINAPI read_bounds(LPVOID value) {
    HWND surface = (HWND)value;
    char line[768];
    while (fgets(line, sizeof(line), stdin)) {
        long fields[8 + CUT_LIMIT * 4];
        int count = 0;
        char *next = line;
        while (count < (int)(sizeof(fields) / sizeof(*fields))) {
            char *end;
            long number = strtol(next, &end, 10);
            if (end == next) break;
            fields[count++] = number;
            next = end;
        }
        if (count < 8 || (count - 8) % 4 != 0) continue;
        Bounds *bounds = malloc(sizeof(*bounds));
        if (!bounds) continue;
        bounds->window = (RECT){ fields[0], fields[1], fields[2], fields[3] };
        bounds->clip = (RECT){ fields[4], fields[5], fields[6], fields[7] };
        bounds->count = (count - 8) / 4;
        for (int i = 0; i < bounds->count; i++) {
            int at = 8 + i * 4;
            bounds->cuts[i] = (RECT){ fields[at], fields[at + 1], fields[at + 2], fields[at + 3] };
        }
        if (!PostMessageW(surface, MESSAGE_BOUNDS, 0, (LPARAM)bounds)) free(bounds);
    }
    PostMessageW(surface, WM_CLOSE, 0, 0);
    return 0;
}

int main(int argc, char **argv) {
    if (argc != 2) return 1;
    HWND parent = (HWND)(uintptr_t)strtoull(argv[1], NULL, 10);
    if (!IsWindow(parent)) return 2;
    SetProcessDpiAwarenessContext(DPI_AWARENESS_CONTEXT_PER_MONITOR_AWARE_V2);
    HINSTANCE instance = GetModuleHandleW(NULL);
    WNDCLASSW type = {
        .lpfnWndProc = events,
        .hInstance = instance,
        .hbrBackground = (HBRUSH)GetStockObject(BLACK_BRUSH),
        .lpszClassName = L"FrangaflixVideoSurface"
    };
    if (!RegisterClassW(&type)) return 3;
    HWND surface = CreateWindowExW(WS_EX_NOPARENTNOTIFY, type.lpszClassName, NULL,
        WS_CHILD | WS_CLIPCHILDREN | WS_CLIPSIBLINGS | WS_DISABLED,
        0, 0, 1, 1, parent, NULL, instance, NULL);
    if (!surface) return 4;
    HANDLE input = CreateThread(NULL, 0, read_bounds, surface, 0, NULL);
    if (!input) return 5;
    CloseHandle(input);
    printf("%llu\n", (unsigned long long)(uintptr_t)surface);
    fflush(stdout);
    MSG message;
    while (GetMessageW(&message, NULL, 0, 0) > 0) {
        TranslateMessage(&message);
        DispatchMessageW(&message);
    }
    return 0;
}
