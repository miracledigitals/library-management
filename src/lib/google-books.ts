export interface GoogleBookInfo {
    title: string;
    authors: string[];
    publisher: string;
    publishedDate: string;
    description: string;
    imageLinks?: {
        thumbnail: string;
    };
    pageCount?: number;
    language: string;
}

export interface GoogleBookSearchResult extends GoogleBookInfo {
    id: string;
    isbn?: string;
}

export async function lookupISBN(isbn: string): Promise<GoogleBookInfo | null> {
    try {
        const formattedIsbn = isbn.replace(/-/g, "");
        const response = await fetch(
            `https://www.googleapis.com/books/v1/volumes?q=isbn:${formattedIsbn}`
        );
        const data = await response.json();

        if (data.totalItems > 0) {
            const volumeInfo = data.items[0].volumeInfo;
            return {
                title: volumeInfo.title || "",
                authors: volumeInfo.authors || [],
                publisher: volumeInfo.publisher || "",
                publishedDate: volumeInfo.publishedDate || "",
                description: volumeInfo.description || "",
                imageLinks: volumeInfo.imageLinks,
                pageCount: volumeInfo.pageCount,
                language: volumeInfo.language || "en",
            };
        }
        return null;
    } catch (error) {
        console.error("Error looking up ISBN:", error);
        return null;
    }
}

function getPreferredIsbn(identifiers?: { type: string; identifier: string }[]) {
    if (!identifiers?.length) return undefined;
    const isbn13 = identifiers.find((item) => item.type === "ISBN_13");
    if (isbn13) return isbn13.identifier;
    const isbn10 = identifiers.find((item) => item.type === "ISBN_10");
    return isbn10?.identifier;
}

export async function searchBooks(query: string): Promise<GoogleBookSearchResult[]> {
    try {
        const response = await fetch(
            `https://www.googleapis.com/books/v1/volumes?q=${encodeURIComponent(query)}&maxResults=10`
        );
        const data = await response.json();
        if (!data.items?.length) return [];
        return data.items.map((item: { id: string; volumeInfo: Record<string, unknown> }) => {
            const volumeInfo = item.volumeInfo as Record<string, unknown> & {
                title?: string;
                authors?: string[];
                publisher?: string;
                publishedDate?: string;
                description?: string;
                imageLinks?: { thumbnail?: string };
                pageCount?: number;
                language?: string;
                industryIdentifiers?: { type: string; identifier: string }[];
            };
            return {
                id: item.id,
                title: volumeInfo.title || "",
                authors: volumeInfo.authors || [],
                publisher: volumeInfo.publisher || "",
                publishedDate: volumeInfo.publishedDate || "",
                description: volumeInfo.description || "",
                imageLinks: volumeInfo.imageLinks?.thumbnail
                    ? { thumbnail: volumeInfo.imageLinks.thumbnail }
                    : undefined,
                pageCount: volumeInfo.pageCount,
                language: volumeInfo.language || "en",
                isbn: getPreferredIsbn(volumeInfo.industryIdentifiers),
            };
        });
    } catch (error) {
        console.error("Error searching books:", error);
        return [];
    }
}

export async function fetchBookCoverFromInternet(
    isbn?: string,
    title?: string,
    author?: string
): Promise<string | null> {
    // 1. Try ISBN lookup via Google Books API first
    if (isbn && !isbn.startsWith("AUTO-")) {
        const cleanIsbn = isbn.replace(/-/g, "").trim();
        try {
            const info = await lookupISBN(cleanIsbn);
            if (info?.imageLinks?.thumbnail) {
                return info.imageLinks.thumbnail.replace("http://", "https://");
            }
        } catch (e) {
            console.warn("Google Books ISBN lookup error:", e);
        }

        // 2. Try OpenLibrary Covers API by ISBN
        if (cleanIsbn.length === 10 || cleanIsbn.length === 13) {
            return `https://covers.openlibrary.org/b/isbn/${cleanIsbn}-L.jpg`;
        }
    }

    // 3. Try Google Books search by Title + Author
    if (title) {
        try {
            const query = `intitle:${title}${author ? ` inauthor:${author}` : ""}`;
            const results = await searchBooks(query);
            const match = results.find((r) => r.imageLinks?.thumbnail);
            if (match?.imageLinks?.thumbnail) {
                return match.imageLinks.thumbnail.replace("http://", "https://");
            }
        } catch (e) {
            console.warn("Google Books search cover lookup error:", e);
        }
    }

    // 4. Return OpenLibrary fallback search or null
    if (isbn && !isbn.startsWith("AUTO-")) {
        const cleanIsbn = isbn.replace(/-/g, "").trim();
        return `https://covers.openlibrary.org/b/isbn/${cleanIsbn}-M.jpg`;
    }

    return null;
}

export function getFallbackCoverUrl(book: { isbn?: string; title?: string }): string | null {
    if (book.isbn && !book.isbn.startsWith("AUTO-")) {
        const cleanIsbn = book.isbn.replace(/-/g, "").trim();
        return `https://covers.openlibrary.org/b/isbn/${cleanIsbn}-M.jpg`;
    }
    return null;
}
