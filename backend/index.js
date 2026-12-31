const express = require("express");
const fs = require("fs");
const path = require("path");
const cors = require("cors");

const app = express();
const PORT = 3000;
const DATA_FILE = path.join(__dirname, "store-data.json");

app.use(cors());
app.use(express.json());

// Starter seed data used when store-data.json does not exist yet.
function getSeedData() {
  return {
    products: [
      { id: 1, name: "Laptop", price: 55000, category: "Electronics", stock: 8 },
      { id: 2, name: "Keyboard", price: 1500, category: "Accessories", stock: 25 },
      { id: 3, name: "Monitor", price: 12000, category: "Electronics", stock: 4 },
      { id: 4, name: "Notebook", price: 180, category: "Stationery", stock: 60 },
      { id: 5, name: "USB-C Hub", price: 2200, category: "Accessories", stock: 3 },
    ],
    cart: [
      // Items have shape: { productId: number, quantity: number }
    ],
    reviews: [
      {
        id: 1,
        productId: 1,
        author: "Aarav",
        rating: 5,
        comment: "Fast performance and great battery life.",
        createdAt: "2026-12-01T10:00:00.000Z",
      },
      {
        id: 2,
        productId: 2,
        author: "Priya",
        rating: 4,
        comment: "Comfortable keys for daily coding.",
        createdAt: "2026-12-05T14:30:00.000Z",
      },
    ],
  };
}

function loadStore() {
  try {
    const raw = fs.readFileSync(DATA_FILE, "utf-8");
    const parsed = JSON.parse(raw);
    if (
      Array.isArray(parsed.products) &&
      Array.isArray(parsed.cart) &&
      Array.isArray(parsed.reviews)
    ) {
      return parsed;
    }
    return getSeedData();
  } catch {
    return getSeedData();
  }
}

function saveStore() {
  fs.writeFileSync(DATA_FILE, JSON.stringify(store, null, 2));
}

function parsePositiveInt(value) {
  const num = Number(value);
  return Number.isInteger(num) && num > 0 ? num : null;
}

function validateProductBody(body) {
  const { name, price, category, stock } = body ?? {};

  if (typeof name !== "string" || !name.trim()) {
    return { error: "Provide a non-empty product name." };
  }
  if (typeof price !== "number" || !Number.isFinite(price) || price < 0) {
    return { error: "Provide a non-negative numeric price." };
  }
  if (typeof category !== "string" || !category.trim()) {
    return { error: "Provide a non-empty category." };
  }
  if (
    typeof stock !== "number" ||
    !Number.isInteger(stock) ||
    stock < 0
  ) {
    return { error: "Provide a non-negative whole-number stock value." };
  }

  return {
    value: {
      name: name.trim(),
      price,
      category: category.trim(),
      stock,
    },
  };
}

function enrichCart() {
  let subtotal = 0;
  const items = store.cart
    .map((entry) => {
      const product = store.products.find((p) => p.id === entry.productId);
      if (!product) return null;
      const lineTotal = product.price * entry.quantity;
      subtotal += lineTotal;
      return {
        productId: product.id,
        name: product.name,
        price: product.price,
        category: product.category,
        stock: product.stock,
        quantity: entry.quantity,
        lineTotal,
      };
    })
    .filter(Boolean);

  return {
    items,
    totalItems: items.reduce((sum, item) => sum + item.quantity, 0),
    subtotal,
  };
}

let store = loadStore();
let nextProductId = store.products.length
  ? Math.max(...store.products.map((p) => p.id)) + 1
  : 1;
let nextReviewId = store.reviews.length
  ? Math.max(...store.reviews.map((r) => r.id)) + 1
  : 1;

// Save on startup so students can inspect store-data.json immediately.
saveStore();

// Root health check
app.get("/", (req, res) => {
  res.json({
    message: "AJAX Day-3 Store API is running",
    totalEndpoints: 10,
    endpoints: [
      "GET    /api/products",
      "GET    /api/products/:id",
      "GET    /api/stats",
      "POST   /api/products",
      "POST   /api/cart",
      "POST   /api/reviews/:productId",
      "PUT    /api/products/:id",
      "PUT    /api/cart/:productId",
      "DELETE /api/products/:id",
      "DELETE /api/cart/:productId",
    ],
  });
});

// ---------------------------------------------------------------------------
// 1. GET /api/products
//    Supports optional query params: ?category=, ?search=, ?sort=price_asc|price_desc
// ---------------------------------------------------------------------------
app.get("/api/products", (req, res) => {
  const { category, search, sort } = req.query;
  let result = [...store.products];

  if (typeof category === "string" && category.trim()) {
    const target = category.trim().toLowerCase();
    result = result.filter((p) => p.category.toLowerCase() === target);
  }

  if (typeof search === "string" && search.trim()) {
    const keyword = search.trim().toLowerCase();
    result = result.filter(
      (p) =>
        p.name.toLowerCase().includes(keyword) ||
        p.category.toLowerCase().includes(keyword)
    );
  }

  if (sort === "price_asc") {
    result.sort((a, b) => a.price - b.price);
  } else if (sort === "price_desc") {
    result.sort((a, b) => b.price - a.price);
  }

  res.status(200).json(result);
});

// ---------------------------------------------------------------------------
// 2. GET /api/products/:id
//    Returns one product along with its reviews.
// ---------------------------------------------------------------------------
app.get("/api/products/:id", (req, res) => {
  const id = parsePositiveInt(req.params.id);
  if (!id) {
    return res.status(400).json({ message: "Product ID must be a positive integer." });
  }

  const product = store.products.find((p) => p.id === id);
  if (!product) {
    return res.status(404).json({ message: "Product not found." });
  }

  const reviews = store.reviews.filter((r) => r.productId === id);
  res.status(200).json({ ...product, reviews });
});

// ---------------------------------------------------------------------------
// 3. GET /api/stats
//    Returns dashboard summary stats and current cart summary.
// ---------------------------------------------------------------------------
app.get("/api/stats", (req, res) => {
  const categoryBreakdown = {};
  let totalInventoryValue = 0;
  let lowStockCount = 0;

  for (const product of store.products) {
    totalInventoryValue += product.price * product.stock;
    if (product.stock < 5) {
      lowStockCount += 1;
    }
    categoryBreakdown[product.category] =
      (categoryBreakdown[product.category] || 0) + 1;
  }

  const cartSummary = enrichCart();

  res.status(200).json({
    totalProducts: store.products.length,
    totalInventoryValue,
    lowStockCount,
    totalReviews: store.reviews.length,
    categories: categoryBreakdown,
    cart: cartSummary,
  });
});

// ---------------------------------------------------------------------------
// 4. POST /api/products
//    Create a new product.
// ---------------------------------------------------------------------------
app.post("/api/products", (req, res) => {
  const { error, value } = validateProductBody(req.body);
  if (error) {
    return res.status(400).json({ message: error });
  }

  const newProduct = {
    id: nextProductId++,
    ...value,
  };

  store.products.push(newProduct);
  saveStore();

  res.status(201).json({
    message: "Product created successfully",
    product: newProduct,
  });
});

// ---------------------------------------------------------------------------
// 5. POST /api/cart
//    Add a product to the cart (or increase quantity if already present).
// ---------------------------------------------------------------------------
app.post("/api/cart", (req, res) => {
  const { productId, quantity } = req.body ?? {};
  const validProductId = parsePositiveInt(productId);
  const validQty = parsePositiveInt(quantity);

  if (!validProductId || !validQty) {
    return res.status(400).json({
      message: "Provide a positive integer productId and quantity.",
    });
  }

  const product = store.products.find((p) => p.id === validProductId);
  if (!product) {
    return res.status(404).json({ message: "Product not found." });
  }

  const existing = store.cart.find((item) => item.productId === validProductId);
  const newQty = (existing ? existing.quantity : 0) + validQty;

  if (newQty > product.stock) {
    return res.status(409).json({
      message: `Only ${product.stock} unit(s) of "${product.name}" available in stock.`,
    });
  }

  if (existing) {
    existing.quantity = newQty;
  } else {
    store.cart.push({ productId: validProductId, quantity: validQty });
  }

  saveStore();

  res.status(201).json({
    message: "Item added to cart",
    cart: enrichCart(),
  });
});

// ---------------------------------------------------------------------------
// 6. POST /api/reviews/:productId
//    Submit a review/rating for a specific product.
// ---------------------------------------------------------------------------
app.post("/api/reviews/:productId", (req, res) => {
  const productId = parsePositiveInt(req.params.productId);
  if (!productId) {
    return res.status(400).json({ message: "Product ID must be a positive integer." });
  }

  const product = store.products.find((p) => p.id === productId);
  if (!product) {
    return res.status(404).json({ message: "Product not found." });
  }

  const { author, rating, comment } = req.body ?? {};
  if (typeof author !== "string" || !author.trim()) {
    return res.status(400).json({ message: "Provide a non-empty author name." });
  }
  if (
    typeof rating !== "number" ||
    !Number.isInteger(rating) ||
    rating < 1 ||
    rating > 5
  ) {
    return res.status(400).json({ message: "Rating must be a whole number from 1 to 5." });
  }
  if (typeof comment !== "string" || !comment.trim()) {
    return res.status(400).json({ message: "Provide a non-empty review comment." });
  }

  const review = {
    id: nextReviewId++,
    productId,
    author: author.trim(),
    rating,
    comment: comment.trim(),
    createdAt: new Date().toISOString(),
  };

  store.reviews.push(review);
  saveStore();

  res.status(201).json({
    message: "Review added successfully",
    review,
  });
});

// ---------------------------------------------------------------------------
// 7. PUT /api/products/:id
//    Replace/update an existing product completely.
// ---------------------------------------------------------------------------
app.put("/api/products/:id", (req, res) => {
  const id = parsePositiveInt(req.params.id);
  if (!id) {
    return res.status(400).json({ message: "Product ID must be a positive integer." });
  }

  const index = store.products.findIndex((p) => p.id === id);
  if (index === -1) {
    return res.status(404).json({ message: "Product not found." });
  }

  const { error, value } = validateProductBody(req.body);
  if (error) {
    return res.status(400).json({ message: error });
  }

  store.products[index] = { id, ...value };
  saveStore();

  res.status(200).json({
    message: "Product updated successfully",
    product: store.products[index],
  });
});

// ---------------------------------------------------------------------------
// 8. PUT /api/cart/:productId
//    Update the quantity of a product already in the cart.
// ---------------------------------------------------------------------------
app.put("/api/cart/:productId", (req, res) => {
  const productId = parsePositiveInt(req.params.productId);
  if (!productId) {
    return res.status(400).json({ message: "Product ID must be a positive integer." });
  }

  const { quantity } = req.body ?? {};
  const validQty = parsePositiveInt(quantity);
  if (!validQty) {
    return res.status(400).json({ message: "Quantity must be a positive integer." });
  }

  const existing = store.cart.find((item) => item.productId === productId);
  if (!existing) {
    return res.status(404).json({ message: "Item is not in the cart." });
  }

  const product = store.products.find((p) => p.id === productId);
  if (!product) {
    return res.status(404).json({ message: "Product not found." });
  }

  if (validQty > product.stock) {
    return res.status(409).json({
      message: `Only ${product.stock} unit(s) of "${product.name}" available in stock.`,
    });
  }

  existing.quantity = validQty;
  saveStore();

  res.status(200).json({
    message: "Cart quantity updated",
    cart: enrichCart(),
  });
});

// ---------------------------------------------------------------------------
// 9. DELETE /api/products/:id
//    Delete a product and remove any matching cart/review records.
// ---------------------------------------------------------------------------
app.delete("/api/products/:id", (req, res) => {
  const id = parsePositiveInt(req.params.id);
  if (!id) {
    return res.status(400).json({ message: "Product ID must be a positive integer." });
  }

  const index = store.products.findIndex((p) => p.id === id);
  if (index === -1) {
    return res.status(404).json({ message: "Product not found." });
  }

  const [deletedProduct] = store.products.splice(index, 1);
  store.cart = store.cart.filter((item) => item.productId !== id);
  store.reviews = store.reviews.filter((review) => review.productId !== id);
  saveStore();

  res.status(200).json({
    message: "Product deleted successfully",
    product: deletedProduct,
  });
});

// ---------------------------------------------------------------------------
// 10. DELETE /api/cart/:productId
//     Remove one product from the shopping cart.
// ---------------------------------------------------------------------------
app.delete("/api/cart/:productId", (req, res) => {
  const productId = parsePositiveInt(req.params.productId);
  if (!productId) {
    return res.status(400).json({ message: "Product ID must be a positive integer." });
  }

  const index = store.cart.findIndex((item) => item.productId === productId);
  if (index === -1) {
    return res.status(404).json({ message: "Item is not in the cart." });
  }

  const [removedItem] = store.cart.splice(index, 1);
  saveStore();

  res.status(200).json({
    message: "Item removed from cart",
    removedItem,
    cart: enrichCart(),
  });
});

// Unknown route handler
app.use((req, res) => {
  res.status(404).json({ message: `Route not found: ${req.method} ${req.originalUrl}` });
});

// Invalid JSON and unexpected server error handler
app.use((err, req, res, next) => {
  if (err instanceof SyntaxError && "body" in err) {
    return res.status(400).json({ message: "Invalid JSON request body." });
  }

  console.error(err);
  res.status(500).json({ message: "Internal server error." });
});

app.listen(PORT, () => {
  console.log(`AJAX Day-3 Store API running at http://localhost:${PORT}`);
});

