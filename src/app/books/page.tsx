"use client";

import { useEffect, useState } from "react";
import { DashboardLayout } from "@/components/layout/DashboardLayout";
import { useBooks } from "@/lib/api/books";
import { useQueryClient } from "@tanstack/react-query";
import type { MembershipType, MembershipStatus } from "@/types";

import { Input } from "@/components/ui/input";
import {
    Select,
    SelectContent,
    SelectItem,
    SelectTrigger,
    SelectValue
} from "@/components/ui/select";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Plus, Search, FilterX } from "lucide-react";
import Link from "next/link";
import { Skeleton } from "@/components/ui/skeleton";
import { Checkbox } from "@/components/ui/checkbox";
import { useDeleteBook, useUpdateBook } from "@/lib/api/books";
import { useAuth } from "@/contexts/AuthContext";
import { useCreateBorrowRequest, useCreateReturnRequest, usePatronRequests, usePatronReturnRequests } from "@/lib/api/requests";
import { usePatronByEmail, useCreatePatron } from "@/lib/api/patrons";
import { usePatronCheckouts } from "@/lib/api/checkouts";
import { Loader2, BookCheck, LayoutGrid, List as ListIcon, Sparkles, Book as BookIcon } from "lucide-react";
import { Card, CardFooter, CardHeader, CardTitle } from "@/components/ui/card";
import { toast } from "sonner";
import { BorrowRequestModal } from "@/components/books/BorrowRequestModal";
import { Book as BookType, Checkout } from "@/types";
import { fetchBookCoverFromInternet, getFallbackCoverUrl } from "@/lib/google-books";

export default function BooksPage() {
    const [search, setSearch] = useState("");
    const [genre, setGenre] = useState("All");
    const [status, setStatus] = useState("All");
    const [selectedIds, setSelectedIds] = useState<string[]>([]);
    const [viewMode, setViewMode] = useState<"table" | "grid">("table");
    const [selectedBookForModal, setSelectedBookForModal] = useState<BookType | null>(null);
    const [isModalOpen, setIsModalOpen] = useState(false);
    const [createdPatronId, setCreatedPatronId] = useState<string>("");
    const [isFetchingCovers, setIsFetchingCovers] = useState(false);
    const queryClient = useQueryClient();

    const { profile, user } = useAuth();
    const { data: books, isLoading, refetch } = useBooks({ search, genre, status });
    const patronEmail = profile?.email || user?.email || "";
    const { data: patron, isLoading: isPatronLoading } = usePatronByEmail(patronEmail);
    const activePatronId = patron?.id || createdPatronId;
    
    const { data: myRequests } = usePatronRequests(activePatronId);
    const { data: myReturnRequests } = usePatronReturnRequests(activePatronId);
    const { data: patronCheckouts } = usePatronCheckouts(activePatronId);
    const deleteBook = useDeleteBook();
    const updateBook = useUpdateBook();
    const createRequest = useCreateBorrowRequest();
    const createReturnRequest = useCreateReturnRequest();
    const createPatron = useCreatePatron();

    const isPatron = profile?.role === "patron";
    const canBulkDelete = profile?.role === "admin";

    const handleAutoFetchCovers = async () => {
        if (!books || books.length === 0) {
            toast.info("No books found in catalog.");
            return;
        }
        setIsFetchingCovers(true);
        toast.info("Auto-fetching book cover images from the internet...");

        let updatedCount = 0;
        try {
            for (const book of books) {
                if (!book.id) continue;
                if (!book.coverImage) {
                    const imageUrl = await fetchBookCoverFromInternet(book.isbn, book.title, book.author);
                    if (imageUrl) {
                        await updateBook.mutateAsync({
                            id: book.id,
                            coverImage: imageUrl,
                        });
                        updatedCount++;
                    }
                }
            }
            if (updatedCount > 0) {
                toast.success(`Successfully added pictures to ${updatedCount} books!`);
                refetch();
            } else {
                toast.info("All catalog books already have pictures!");
            }
        } catch (err: unknown) {
            console.error("Error auto-fetching covers:", err);
            toast.error("Failed to auto-fetch some book covers.");
        } finally {
            setIsFetchingCovers(false);
        }
    };

    useEffect(() => {
        const savedMode = localStorage.getItem("books_view_mode") as "table" | "grid" | null;
        if (savedMode && (savedMode === "table" || savedMode === "grid")) {
            setViewMode(savedMode);
        }
    }, []);

    const handleViewChange = (mode: "table" | "grid") => {
        setViewMode(mode);
        try {
            localStorage.setItem("books_view_mode", mode);
        } catch {
            // ignore storage errors
        }
    };

    const resetFilters = () => {
        setSearch("");
        setGenre("All");
        setStatus("All");
    };

    const handleBulkDelete = async () => {
        if (selectedIds.length === 0) return;
        try {
            await Promise.all(selectedIds.map(id => deleteBook.mutateAsync(id)));
            toast.success(`${selectedIds.length} books deleted.`);
            setSelectedIds([]);
            refetch(); // Re-fetch books after deletion
        } catch (error: unknown) {
            const message = error instanceof Error ? error.message : "Failed to delete some books.";
            toast.error(message);
        }
    };

    const toggleSelect = (id: string) => {
        setSelectedIds(prev =>
            prev.includes(id) ? prev.filter(i => i !== id) : [...prev, id]
        );
    };

    const toggleSelectAll = () => {
        if (!canBulkDelete) return;
        if (books && selectedIds.length === books.length) {
            setSelectedIds([]);
        } else if (books) {
            setSelectedIds(books.map(book => book.id!).filter(Boolean));
        }
    };

    const handleRequestBorrow = async (book: BookType) => {
        if (!profile) return;
        
        if (isPatronLoading) {
            toast.info("Loading account details. Please wait a moment...");
            return;
        }
        
        let currentPatron = patron;
        
        if (!currentPatron?.id) {
            toast.info("Setting up your library account profile...");
            try {
                const newPatron = await createPatron.mutateAsync({
                    memberId: `MB${new Date().toISOString().slice(0, 10).replace(/-/g, '')}${Math.floor(Math.random() * 1000).toString().padStart(3, '0')}`,
                    email: patronEmail,
                    firstName: profile.displayName?.split(' ')[0] || '',
                    lastName: profile.displayName?.split(' ').slice(1).join(' ') || '',
                    phone: '',
                    address: {
                        street: '',
                        city: '',
                        zipCode: ''
                    },
                    membershipStatus: 'active',
                    membershipType: 'standard',
                    expiryDate: new Date(Date.now() + 365 * 24 * 60 * 60 * 1000).toISOString(),
                    maxBooksAllowed: 5,
                    currentCheckouts: 0,
                    totalCheckoutsHistory: 0,
                    finesDue: 0,
                    notes: ''
                });
                currentPatron = newPatron;
                setCreatedPatronId(newPatron.id || "");
                toast.success("Account setup completed!");
            } catch (err: any) {
                console.error("Account setup failed:", err);
                const errMsg = err?.message || (typeof err === 'string' ? err : "Unknown account setup error");
                toast.error(`Account setup failed: ${errMsg}`);
                return;
            }
        }
        
        console.log("Debug: Proceeding with patron:", currentPatron);
        setSelectedBookForModal(book);
        setIsModalOpen(true);
    };

    const handleRequestReturn = async (checkout: Checkout, book: BookType) => {
        if (!profile || !patron?.id) return;

        try {
            await createReturnRequest.mutateAsync({
                checkoutId: checkout.id,
                bookId: book.id || "",
                patronId: patron.id,
                requesterName: profile.displayName || profile.email || "Patron",
                bookTitle: book.title
            });
            toast.success("Return request sent.");
        } catch (error: unknown) {
            const message = error instanceof Error ? error.message : "Failed to request return.";
            toast.error(message);
        }
    };

    return (
        <DashboardLayout>
            <div className="space-y-6">
                <div className="flex flex-col gap-3 text-center sm:flex-row sm:items-center sm:justify-between sm:text-left">
                    <div className="text-center sm:text-left">
                        <h1 className="text-3xl font-bold tracking-tight">Books</h1>
                        <p className="text-muted-foreground">
                            Manage your library&apos;s collection and inventory.
                        </p>
                    </div>
                    <div className="flex flex-col gap-2 sm:flex-row sm:justify-end sm:items-center">
                        {selectedIds.length > 0 && (
                            <Button variant="destructive" onClick={handleBulkDelete} className="w-full sm:w-auto">
                                Delete Selected ({selectedIds.length})
                            </Button>
                        )}
                        <Button
                            variant="outline"
                            onClick={handleAutoFetchCovers}
                            disabled={isFetchingCovers}
                            className="gap-2 w-full sm:w-auto"
                            title="Auto-fetch missing cover images from the internet"
                        >
                            {isFetchingCovers ? (
                                <Loader2 className="h-4 w-4 animate-spin text-primary" />
                            ) : (
                                <Sparkles className="h-4 w-4 text-amber-500" />
                            )}
                            {isFetchingCovers ? "Fetching Covers..." : "Auto-Fetch Covers"}
                        </Button>
                        {profile?.role === "admin" && (
                            <Link href="/books/new">
                                <Button className="gap-2 w-full sm:w-auto">
                                    <Plus className="h-4 w-4" />
                                    Add New Book
                                </Button>
                            </Link>
                        )}
                    </div>
                </div>

                <div className="flex flex-col gap-3 bg-card p-4 rounded-lg border shadow-sm sm:flex-row sm:flex-wrap sm:items-center">
                    <div className="relative w-full sm:flex-1 sm:min-w-[260px]">
                        <Search className="absolute left-2.5 top-2.5 h-4 w-4 text-muted-foreground" />
                        <Input
                            placeholder="Search by title, author, or ISBN..."
                            className="pl-8"
                            value={search}
                            onChange={(e) => setSearch(e.target.value)}
                        />
                    </div>

                    <Select value={genre} onValueChange={setGenre}>
                        <SelectTrigger className="w-full sm:w-[180px]">
                            <SelectValue placeholder="Genre" />
                        </SelectTrigger>
                        <SelectContent>
                            <SelectItem value="All">All Genres</SelectItem>
                        </SelectContent>
                    </Select>

                    <Select value={status} onValueChange={setStatus}>
                        <SelectTrigger className="w-full sm:w-[180px]">
                            <SelectValue placeholder="Status" />
                        </SelectTrigger>
                        <SelectContent>
                            <SelectItem value="All">All Status</SelectItem>
                            <SelectItem value="available">Available</SelectItem>
                            <SelectItem value="low_stock">Low Stock</SelectItem>
                            <SelectItem value="unavailable">Unavailable</SelectItem>
                        </SelectContent>
                    </Select>

                    <div className="flex items-center justify-between gap-2 w-full sm:w-auto sm:ml-auto">
                        <Button variant="ghost" onClick={resetFilters} className="gap-2 sm:w-auto">
                            <FilterX className="h-4 w-4" />
                            Reset
                        </Button>

                        <div className="flex border rounded-md shrink-0">
                            <Button
                                variant={viewMode === "grid" ? "secondary" : "ghost"}
                                size="sm"
                                className="rounded-r-none px-3"
                                onClick={() => handleViewChange("grid")}
                                title="Grid view"
                                aria-label="Grid view"
                            >
                                <LayoutGrid className="h-4 w-4" />
                            </Button>
                            <Button
                                variant={viewMode === "table" ? "secondary" : "ghost"}
                                size="sm"
                                className="rounded-l-none px-3"
                                onClick={() => handleViewChange("table")}
                                title="List view"
                                aria-label="List view"
                            >
                                <ListIcon className="h-4 w-4" />
                            </Button>
                        </div>
                    </div>
                </div>

                {viewMode === "table" ? (
                    <div className="rounded-lg border bg-card shadow-xs overflow-hidden w-full">
                        {/* Table / List Header */}
                        <div className="bg-muted/50 border-b px-3 py-2.5 sm:px-4 flex items-center justify-between text-xs font-semibold text-muted-foreground uppercase tracking-wider w-full">
                            <div className="flex items-center gap-3 flex-1 min-w-0">
                                <Checkbox
                                    checked={books && selectedIds.length === books.length && books.length > 0}
                                    onCheckedChange={toggleSelectAll}
                                />
                                <span>Book Details</span>
                            </div>
                            <div className="hidden lg:flex items-center gap-6 shrink-0 mr-4 font-semibold">
                                <span className="w-24">Genre</span>
                                <span className="w-28">ISBN</span>
                                <span className="w-24 text-center">Availability</span>
                            </div>
                            <div className="flex items-center gap-4 shrink-0">
                                <span className="hidden sm:inline">Status & Actions</span>
                                <span className="sm:hidden">Actions</span>
                            </div>
                        </div>

                        {/* List Items */}
                        <div className="divide-y divide-border">
                            {isLoading ? (
                                Array.from({ length: 5 }).map((_, i) => (
                                    <div key={i} className="p-3 sm:p-4 flex items-center justify-between gap-3">
                                        <div className="flex items-center gap-3 flex-1">
                                            <Skeleton className="h-4 w-4 shrink-0" />
                                            <div className="space-y-1 flex-1">
                                                <Skeleton className="h-4 w-1/3" />
                                                <Skeleton className="h-3 w-1/4" />
                                            </div>
                                        </div>
                                        <Skeleton className="h-8 w-24 shrink-0" />
                                    </div>
                                ))
                            ) : books?.length === 0 ? (
                                <div className="py-12 text-center text-muted-foreground italic text-sm">
                                    No books found. Try adjusting your filters.
                                </div>
                            ) : (
                                books?.map((book) => {
                                    const coverUrl = book.coverImage || getFallbackCoverUrl(book);
                                    return (
                                        <div
                                            key={book.id || `book-${book.isbn}`}
                                            className="p-3 sm:p-4 hover:bg-muted/40 transition-colors w-full min-w-0 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
                                        >
                                            {/* Left: Checkbox & Book Info */}
                                            <div className="flex items-start sm:items-center gap-3 min-w-0 flex-1">
                                                <Checkbox
                                                    checked={selectedIds.includes(book.id || "")}
                                                    onCheckedChange={() => toggleSelect(book.id || "")}
                                                    className="mt-1 sm:mt-0 shrink-0"
                                                />
                                                {coverUrl ? (
                                                    <img
                                                        src={coverUrl}
                                                        alt={book.title}
                                                        loading="lazy"
                                                        className="w-9 h-12 object-cover rounded shadow-2xs shrink-0 hidden xs:block"
                                                    />
                                                ) : (
                                                    <div className="w-9 h-12 bg-muted rounded flex items-center justify-center shrink-0 hidden xs:flex">
                                                        <BookIcon className="h-4 w-4 text-muted-foreground/60" />
                                                    </div>
                                                )}
                                            <div className="min-w-0 flex-1">
                                                <div className="flex items-center gap-2">
                                                    <h3 className="font-semibold text-sm sm:text-base text-foreground truncate leading-snug">
                                                        {book.title}
                                                    </h3>
                                                </div>
                                                <p className="text-xs sm:text-sm text-muted-foreground truncate mt-0.5">
                                                    {book.author}
                                                </p>
                                                {/* Mobile-only inline details */}
                                                <div className="flex flex-wrap items-center gap-2 mt-1.5 text-xs text-muted-foreground lg:hidden">
                                                    <span className="bg-muted px-2 py-0.5 rounded text-[11px] font-medium">
                                                        {book.genre}
                                                    </span>
                                                    <span className="font-medium text-[11px]">
                                                        {book.availableCopies} / {book.totalCopies} available
                                                    </span>
                                                </div>
                                            </div>
                                        </div>

                                        {/* Middle (Desktop): Genre, ISBN, Availability */}
                                        <div className="hidden lg:flex items-center gap-6 shrink-0 text-xs text-muted-foreground">
                                            <span className="w-24 truncate">{book.genre}</span>
                                            <span className="font-mono text-xs w-28 truncate">{book.isbn}</span>
                                            <span className="w-24 text-center font-medium">
                                                {book.availableCopies} / {book.totalCopies}
                                            </span>
                                        </div>

                                        {/* Right: Status Badge & Action Buttons */}
                                        <div className="flex items-center justify-between sm:justify-end gap-3 shrink-0 pt-2 sm:pt-0 border-t sm:border-t-0 border-border/40">
                                            <Badge
                                                variant={
                                                    book.status === "available" ? "default" :
                                                        book.status === "low_stock" ? "secondary" : "destructive"
                                                }
                                                className="capitalize text-xs shrink-0"
                                            >
                                                {book.status.replace("_", " ")}
                                            </Badge>

                                            <div className="flex items-center gap-2 shrink-0">
                                                <Link href={`/books/${book.id}`}>
                                                    <Button variant="outline" size="sm" className="h-8 px-2.5 text-xs">
                                                        View
                                                    </Button>
                                                </Link>

                                                {isPatron && (
                                                    (() => {
                                                        const activeCheckout = patronCheckouts?.find(checkout => checkout.bookId === book.id);
                                                        if (activeCheckout) {
                                                            const pendingReturn = myReturnRequests?.find(
                                                                request => request.checkoutId === activeCheckout.id && request.status === "pending"
                                                            );
                                                            if (pendingReturn) {
                                                                return (
                                                                    <Badge variant="secondary" className="bg-blue-100 text-blue-700 hover:bg-blue-100 border-blue-200 py-1 h-8">
                                                                        Return Requested
                                                                    </Badge>
                                                                );
                                                            }
                                                            return (
                                                                <Button
                                                                    size="sm"
                                                                    variant="outline"
                                                                    className="h-8 px-2.5 text-xs gap-1.5"
                                                                    disabled={createReturnRequest.isPending}
                                                                    onClick={() => handleRequestReturn(activeCheckout, book)}
                                                                >
                                                                    {createReturnRequest.isPending ? <Loader2 className="h-3 w-3 animate-spin" /> : null}
                                                                    Return
                                                                </Button>
                                                            );
                                                        }
                                                        const existingRequest = myRequests?.find(r => r.bookId === book.id && r.status === "pending");
                                                        if (existingRequest) {
                                                            return (
                                                                <Badge variant="secondary" className="bg-amber-100 text-amber-700 hover:bg-amber-100 border-amber-200 py-1 h-8">
                                                                    Pending
                                                                </Badge>
                                                            );
                                                        }

                                                        return (
                                                            <Button
                                                                size="sm"
                                                                className="h-8 px-3 text-xs gap-1.5"
                                                                disabled={book.availableCopies === 0 || createRequest.isPending}
                                                                onClick={() => handleRequestBorrow(book)}
                                                            >
                                                                {createRequest.isPending ? (
                                                                    <Loader2 className="h-3 w-3 animate-spin" />
                                                                ) : (
                                                                    <BookCheck className="h-3.5 w-3.5" />
                                                                )}
                                                                Apply
                                                            </Button>
                                                        );
                                                    })()
                                                )}
                                            </div>
                                        </div>
                                    </div>
                                );
                            })
                        )}
                        </div>
                    </div>
                ) : (
                    <div className="grid gap-6 grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
                        {isLoading ? (
                            Array.from({ length: 8 }).map((_, i) => (
                                <Card key={i} className="overflow-hidden">
                                    <Skeleton className="aspect-[3/4] w-full" />
                                    <CardHeader className="p-4">
                                        <Skeleton className="h-5 w-2/3" />
                                        <Skeleton className="h-4 w-1/2" />
                                    </CardHeader>
                                    <CardFooter className="p-4 pt-0">
                                        <Skeleton className="h-9 w-full" />
                                    </CardFooter>
                                </Card>
                            ))
                        ) : books?.length === 0 ? (
                            <div className="col-span-full py-12 text-center text-muted-foreground italic bg-card border rounded-lg">
                                No books found. Try adjusting your filters.
                            </div>
                        ) : (
                            books?.map((book) => {
                                const coverUrl = book.coverImage || getFallbackCoverUrl(book);
                                return (
                                    <Card key={book.id || `card-${book.isbn}`} className="overflow-hidden flex flex-col group transition-shadow sm:hover:shadow-md">
                                        <div className="aspect-[3/4] bg-muted relative overflow-hidden flex items-center justify-center">
                                            {coverUrl ? (
                                                <img
                                                    src={coverUrl}
                                                    alt={book.title}
                                                    loading="lazy"
                                                    decoding="async"
                                                    className="object-cover w-full h-full transition-transform duration-300 sm:group-hover:scale-105"
                                                />
                                            ) : (
                                                <div className="flex flex-col items-center justify-center h-full text-muted-foreground italic text-xs p-4 text-center">
                                                    <BookIcon className="h-8 w-8 mb-2 opacity-50" />
                                                    <span>{book.title}</span>
                                                </div>
                                            )}
                                        <div className="absolute top-2 right-2 flex flex-col gap-2">
                                            <Badge variant={
                                                book.status === "available" ? "default" :
                                                    book.status === "low_stock" ? "secondary" : "destructive"
                                            } className="shadow-sm">
                                                {book.status.replace("_", " ")}
                                            </Badge>
                                        </div>
                                    </div>
                                    <CardHeader className="p-4 flex-1">
                                        <CardTitle className="text-lg line-clamp-1">{book.title}</CardTitle>
                                        <p className="text-sm text-muted-foreground line-clamp-1">{book.author}</p>
                                        <div className="mt-2 text-xs flex justify-between text-muted-foreground">
                                            <span>{book.genre}</span>
                                            <span>{book.availableCopies} available</span>
                                        </div>
                                    </CardHeader>
                                    <CardFooter className="p-4 pt-0 flex gap-2">
                                        <Link href={`/books/${book.id}`} className="flex-1">
                                            <Button variant="outline" size="sm" className="w-full">View Details</Button>
                                        </Link>
                                        {isPatron && (
                                            (() => {
                                                const activeCheckout = patronCheckouts?.find(checkout => checkout.bookId === book.id);
                                                if (activeCheckout) {
                                                    const pendingReturn = myReturnRequests?.find(
                                                        request => request.checkoutId === activeCheckout.id && request.status === "pending"
                                                    );
                                                    if (pendingReturn) {
                                                        return <Badge variant="secondary" className="bg-blue-100 text-blue-700 hover:bg-blue-100 border-blue-200 py-1.5 h-9 grow">Return Requested</Badge>;
                                                    }
                                                    return (
                                                        <Button
                                                            size="sm"
                                                            variant="outline"
                                                            className="flex-1 gap-1.5"
                                                            disabled={createReturnRequest.isPending}
                                                            onClick={() => handleRequestReturn(activeCheckout, book)}
                                                        >
                                                            {createReturnRequest.isPending ? <Loader2 className="h-3 w-3 animate-spin" /> : null}
                                                            Request Return
                                                        </Button>
                                                    );
                                                }
                                                const existingRequest = myRequests?.find(r => r.bookId === book.id && r.status === "pending");
                                                if (existingRequest) return <Badge variant="secondary" className="bg-amber-100 text-amber-700 hover:bg-amber-100 border-amber-200 py-1.5 h-9 grow">Pending</Badge>;

                                                return (
                                                    <Button
                                                        size="sm"
                                                        className="flex-1 gap-1.5"
                                                        disabled={book.availableCopies === 0 || createRequest.isPending}
                                                        onClick={() => handleRequestBorrow(book)}
                                                    >
                                                        {createRequest.isPending ? <Loader2 className="h-3 w-3 animate-spin" /> : <BookCheck className="h-3.5 w-3.5" />}
                                                        Apply
                                                    </Button>
                                                );
                                            })()
                                        )}
                                    </CardFooter>
                                </Card>
                            );
                        })
                    )}
                    </div>
                )}
            </div>

            {selectedBookForModal && (
                <BorrowRequestModal
                    book={selectedBookForModal}
                    open={isModalOpen}
                    onOpenChange={setIsModalOpen}
                    patronId={activePatronId}
                    patronName={profile?.displayName || profile?.email || "Patron"}
                />
            )}
        </DashboardLayout>
    );
}
