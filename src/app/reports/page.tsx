"use client";

import { DashboardLayout } from "@/components/layout/DashboardLayout";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import {
    LineChart,
    Line,
    XAxis,
    YAxis,
    CartesianGrid,
    Tooltip,
    ResponsiveContainer,
    BarChart,
    Bar,
    PieChart,
    Pie,
    Cell
} from "recharts";
import { useQuery } from "@tanstack/react-query";
import { supabase, assertSupabaseConfigured } from "@/lib/supabase";
import { Loader2 } from "lucide-react";

const COLORS = ["#4F46E5", "#10B981", "#F59E0B", "#F43F5E", "#8B5CF6", "#EC4899", "#3B82F6"];

export default function ReportsPage() {
    const { data: books, isLoading: booksLoading } = useQuery({
        queryKey: ["reports", "books"],
        queryFn: async () => {
            assertSupabaseConfigured();
            const { data, error } = await supabase.from("books").select("*");
            if (error) {
                console.error("Error fetching books for reports:", error);
                throw error;
            }
            return data || [];
        }
    });

    const { data: checkouts, isLoading: checkoutsLoading } = useQuery({
        queryKey: ["reports", "checkouts"],
        queryFn: async () => {
            assertSupabaseConfigured();
            const { data, error } = await supabase.from("checkouts").select("*");
            if (error) {
                console.error("Error fetching checkouts for reports:", error);
                throw error;
            }
            return data || [];
        }
    });

    const { data: patrons, isLoading: patronsLoading } = useQuery({
        queryKey: ["reports", "patrons"],
        queryFn: async () => {
            assertSupabaseConfigured();
            const { data, error } = await supabase.from("patrons").select("*");
            if (error) {
                console.error("Error fetching patrons for reports:", error);
                throw error;
            }
            return data || [];
        }
    });

    const isLoading = booksLoading || checkoutsLoading || patronsLoading;

    // 1. Checkout Trends (Last 7 Days)
    const days = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];
    const last7Days = Array.from({ length: 7 }).map((_, i) => {
        const d = new Date();
        d.setDate(d.getDate() - i);
        return {
            dateStr: d.toDateString(),
            name: days[d.getDay()],
            value: 0
        };
    }).reverse();

    if (checkouts) {
        checkouts.forEach((co: any) => {
            if (!co.checkout_date) return;
            const checkoutDateStr = new Date(co.checkout_date).toDateString();
            const dayMatch = last7Days.find(day => day.dateStr === checkoutDateStr);
            if (dayMatch) {
                dayMatch.value += 1;
            }
        });
    }

    // 2. Popular Books
    const bookCounts: Record<string, number> = {};
    if (checkouts) {
        checkouts.forEach((co: any) => {
            const title = co.book_title || "Unknown Title";
            bookCounts[title] = (bookCounts[title] || 0) + 1;
        });
    }
    const popularBooksData = Object.entries(bookCounts)
        .map(([title, count]) => ({ title, checkouts: count }))
        .sort((a, b) => b.checkouts - a.checkouts)
        .slice(0, 5);

    // 3. Collection by Genre
    const genreCounts: Record<string, number> = {};
    if (books) {
        books.forEach((b: any) => {
            if (b.genre && Array.isArray(b.genre)) {
                b.genre.forEach((g: string) => {
                    genreCounts[g] = (genreCounts[g] || 0) + 1;
                });
            }
        });
    }
    const genreData = Object.entries(genreCounts)
        .map(([name, value]) => ({ name, value }))
        .sort((a, b) => b.value - a.value);

    // 4. Inventory Summary
    const totalCollectionValue = books?.reduce((acc: number, b: any) => {
        const copies = b.total_copies || 0;
        const price = b.metadata?.price || b.metadata?.cost || 25.00;
        return acc + (copies * price);
    }, 0) || 0;

    const lostCheckouts = checkouts?.filter((co: any) => co.status === "lost") || [];
    const lostReplacementFund = lostCheckouts.length * 50.00;

    const outstandingFines = patrons?.reduce((acc: number, p: any) => {
        const fine = typeof p.fines_due === "number" ? p.fines_due : parseFloat(p.fines_due || "0");
        return acc + fine;
    }, 0) || 0;

    return (
        <DashboardLayout>
            <div className="space-y-6">
                <div className="text-center sm:text-left">
                    <h1 className="text-3xl font-bold tracking-tight">Reports & Analytics</h1>
                    <p className="text-muted-foreground">Insights into library usage and collection performance.</p>
                </div>

                <div className="grid gap-6 md:grid-cols-2">
                    <Card>
                        <CardHeader>
                            <CardTitle>Checkout Trends (Last 7 Days)</CardTitle>
                        </CardHeader>
                        <CardContent className="h-[300px] flex items-center justify-center">
                            {isLoading ? (
                                <div className="flex flex-col items-center gap-2">
                                    <Loader2 className="h-8 w-8 animate-spin text-indigo-600" />
                                    <span className="text-sm text-muted-foreground">Loading checkout trends...</span>
                                </div>
                            ) : last7Days.every(d => d.value === 0) ? (
                                <span className="text-sm text-muted-foreground">No recent checkouts</span>
                            ) : (
                                <ResponsiveContainer width="100%" height="100%">
                                    <LineChart data={last7Days}>
                                        <CartesianGrid strokeDasharray="3 3" vertical={false} />
                                        <XAxis dataKey="name" />
                                        <YAxis />
                                        <Tooltip />
                                        <Line
                                            type="monotone"
                                            dataKey="value"
                                            stroke="#4F46E5"
                                            strokeWidth={2}
                                            dot={{ r: 4 }}
                                            activeDot={{ r: 6 }}
                                        />
                                    </LineChart>
                                </ResponsiveContainer>
                            )}
                        </CardContent>
                    </Card>

                    <Card>
                        <CardHeader>
                            <CardTitle>Popular Books</CardTitle>
                        </CardHeader>
                        <CardContent className="h-[300px] flex items-center justify-center">
                            {isLoading ? (
                                <div className="flex flex-col items-center gap-2">
                                    <Loader2 className="h-8 w-8 animate-spin text-emerald-500" />
                                    <span className="text-sm text-muted-foreground">Loading popular books...</span>
                                </div>
                            ) : popularBooksData.length === 0 ? (
                                <span className="text-sm text-muted-foreground">No popular books data available</span>
                            ) : (
                                <ResponsiveContainer width="100%" height="100%">
                                    <BarChart data={popularBooksData} layout="vertical">
                                        <CartesianGrid strokeDasharray="3 3" horizontal={false} />
                                        <XAxis type="number" hide />
                                        <YAxis dataKey="title" type="category" width={100} fontSize={12} />
                                        <Tooltip />
                                        <Bar dataKey="checkouts" fill="#10B981" radius={[0, 4, 4, 0]} />
                                    </BarChart>
                                </ResponsiveContainer>
                            )}
                        </CardContent>
                    </Card>

                    <Card>
                        <CardHeader>
                            <CardTitle>Collection by Genre</CardTitle>
                        </CardHeader>
                        <CardContent className="h-[300px] flex items-center justify-center">
                            {isLoading ? (
                                <div className="flex flex-col items-center gap-2">
                                    <Loader2 className="h-8 w-8 animate-spin text-amber-500" />
                                    <span className="text-sm text-muted-foreground">Loading genre collection...</span>
                                </div>
                            ) : genreData.length === 0 ? (
                                <span className="text-sm text-muted-foreground">No genre data available</span>
                            ) : (
                                <ResponsiveContainer width="100%" height="100%">
                                    <PieChart>
                                        <Pie
                                            data={genreData}
                                            cx="50%"
                                            cy="50%"
                                            innerRadius={60}
                                            outerRadius={80}
                                            paddingAngle={5}
                                            dataKey="value"
                                        >
                                            {genreData.map((entry, index) => (
                                                <Cell key={`cell-${index}`} fill={COLORS[index % COLORS.length]} />
                                            ))}
                                        </Pie>
                                        <Tooltip />
                                    </PieChart>
                                </ResponsiveContainer>
                            )}
                        </CardContent>
                    </Card>

                    <Card>
                        <CardHeader>
                            <CardTitle>Inventory Summary</CardTitle>
                        </CardHeader>
                        <CardContent className="space-y-4 pt-4 flex flex-col justify-center min-h-[300px]">
                            {isLoading ? (
                                <div className="flex flex-col items-center justify-center gap-2 py-8">
                                    <Loader2 className="h-8 w-8 animate-spin text-indigo-600" />
                                    <span className="text-sm text-muted-foreground">Loading inventory data...</span>
                                </div>
                            ) : (
                                <>
                                    <div className="flex flex-col gap-2 text-center bg-muted/50 p-3 rounded-lg sm:flex-row sm:items-center sm:justify-between sm:text-left">
                                        <span className="text-sm font-medium">Total Collection Value</span>
                                        <span className="font-bold text-lg">
                                            {new Intl.NumberFormat("en-US", { style: "currency", currency: "USD" }).format(totalCollectionValue)}
                                        </span>
                                    </div>
                                    <div className="flex flex-col gap-2 text-center bg-muted/50 p-3 rounded-lg sm:flex-row sm:items-center sm:justify-between sm:text-left">
                                        <span className="text-sm font-medium">Lost Replacement Fund</span>
                                        <span className="font-bold text-lg text-rose-600">
                                            {new Intl.NumberFormat("en-US", { style: "currency", currency: "USD" }).format(lostReplacementFund)}
                                        </span>
                                    </div>
                                    <div className="flex flex-col gap-2 text-center bg-muted/50 p-3 rounded-lg sm:flex-row sm:items-center sm:justify-between sm:text-left">
                                        <span className="text-sm font-medium">Outstanding Fines</span>
                                        <span className="font-bold text-lg text-amber-600">
                                            {new Intl.NumberFormat("en-US", { style: "currency", currency: "USD" }).format(outstandingFines)}
                                        </span>
                                    </div>
                                </>
                            )}
                        </CardContent>
                    </Card>
                </div>
            </div>
        </DashboardLayout>
    );
}
