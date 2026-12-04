const menuButton=document.querySelector("#menu-btn");
    const navLinks=document.querySelector("#nav-links");
    menuButton.addEventListener("click",()=>{
      const open=navLinks.classList.toggle("open");
      menuButton.setAttribute("aria-expanded",open);
    });
    navLinks.addEventListener("click",e=>{
      if(e.target.closest("a")) navLinks.classList.remove("open");
    });

    const chips=[...document.querySelectorAll(".chip")];
    const cards=[...document.querySelectorAll(".product-card")];
    const cultureFilters=["filipino","japan","europe","southasia","china"];
    const cultureMeta=[
      {key:"filipino",title:"Philippines",label:"Filipino traditions"},
      {key:"japan",title:"Japan",label:"Japanese traditions"},
      {key:"europe",title:"Europe",label:"European traditions"},
      {key:"southasia",title:"India & Persia",label:"South Asian traditions"},
      {key:"china",title:"China",label:"Chinese traditions"}
    ];
    const cultureSections=document.querySelector("#culture-sections");
    const originalGrid=document.querySelector(".product-grid");
    cultureMeta.forEach(meta=>{
      const section=document.createElement("section");
      section.className="culture-section";
      section.id="culture-"+meta.key;
      section.dataset.culture=meta.key;
      section.innerHTML='<div class="culture-heading"><h3>'+meta.title+'</h3><span>'+meta.label+'</span></div><div class="culture-grid"></div>';
      cards.filter(card=>card.dataset.culture===meta.key).forEach(card=>{
        section.querySelector(".culture-grid").appendChild(card);
      });
      cultureSections.appendChild(section);
    });
    if(originalGrid) originalGrid.style.display="none";
    cards.forEach(card=>{
      const itemSlug=card.dataset.name.toLowerCase().replace(/[^a-z0-9]+/g,"-").replace(/^-|-$/g,"");
      const itemUrl=new URL("products/"+itemSlug+".html",window.location.href);
      const image=card.querySelector(".product-image");
      const title=card.querySelector(".product-info h3");
      [image,title].forEach(element=>{
        const link=document.createElement("a");
        link.className=element===image?"product-image-link":"product-title-link";
        link.href=itemUrl.href;
        link.target="_blank";
        link.rel="noopener noreferrer";
        link.setAttribute("aria-label","View "+card.dataset.name+" details in a new tab");
        element.parentNode.insertBefore(link,element);
        link.appendChild(element);
      });
    });

    let activeFilter="all";
    const searchInput=document.querySelector("#sword-search");
    const searchStatus=document.querySelector("#search-status");
    function applyFilters(){
      const query=searchInput.value.trim().toLowerCase();
      let visibleCount=0;
      cards.forEach(card=>{
        const typeMatch=card.dataset.type===activeFilter;
        const cultureMatch=card.dataset.culture===activeFilter;
        const filterMatch=activeFilter==="all"||typeMatch||cultureMatch;
        const textMatch=!query||card.textContent.toLowerCase().includes(query);
        card.hidden=!(filterMatch&&textMatch);
        if(!card.hidden) visibleCount++;
      });
      cultureMeta.forEach(meta=>{
        const section=document.querySelector("#culture-"+meta.key);
        const sectionMatches=activeFilter==="all"||activeFilter===meta.key||!cultureFilters.includes(activeFilter);
        section.hidden=!sectionMatches||!section.querySelector(".product-card:not([hidden])");
      });
      chips.forEach(chip=>chip.classList.toggle("active",chip.dataset.filter===activeFilter));
      searchStatus.textContent=query?visibleCount+" sword"+(visibleCount===1?"":"s")+" found":"";
    }

    function filterCards(filter){
      activeFilter=filter;
      applyFilters();
    }
    chips.forEach(chip=>chip.addEventListener("click",()=>filterCards(chip.dataset.filter)));
    document.querySelectorAll("[data-filter-link]").forEach(link=>{
      link.addEventListener("click",()=>filterCards(link.dataset.filterLink));
    });
    searchInput.addEventListener("input",applyFilters);
    document.querySelector("#search-toggle").addEventListener("click",()=>{
      document.querySelector("#collection").scrollIntoView({behavior:"smooth"});
      setTimeout(()=>searchInput.focus(),350);
    });

    const cartStorageKey="pamana-cart-v1";
    const ordersStorageKey="pamana-orders-v1";
    const cartModal=document.querySelector("#cart-modal");
    const cartItems=document.querySelector("#cart-items");
    const cartCount=document.querySelector("#cart-count");
    const cartSubtotal=document.querySelector("#cart-subtotal");
    const orderHistoryItems=document.querySelector("#order-history-items");
    const orderHistory=document.querySelector("#order-history");
    const storageMessage=document.querySelector("#storage-message");
    const checkoutMessage=document.querySelector("#checkout-message");
    const productPrices=new Map(cards.map(card=>[
      card.dataset.name,
      Number(card.querySelector(".price").textContent.replace(/[^\d]/g,""))
    ]));
    const maximumSavedOrders=20;

    function readStoredData(key, isValid){
      try{
        const serialized=window.localStorage.getItem(key);
        if(serialized===null) return null;
        const value=JSON.parse(serialized);
        if(!isValid(value)) throw new Error("Stored data is invalid.");
        return value;
      }catch(error){
        storageMessage.textContent="Saved shopping data could not be read. Clear this site's saved data or use another browser to start fresh.";
        return null;
      }
    }
    function isValidCart(value){
      return value!==null&&typeof value==="object"&&!Array.isArray(value)
        &&Object.entries(value).every(([name,quantity])=>productPrices.has(name)
          &&Number.isInteger(quantity)&&quantity>0&&quantity<=99);
    }
    function isValidOrders(value){
      return Array.isArray(value)&&value.length<=maximumSavedOrders&&value.every(order=>
        order&&typeof order.sessionId==="string"&&/^cs_test_[A-Za-z0-9]+$/.test(order.sessionId)
        &&typeof order.createdAt==="string"&&Number.isFinite(Date.parse(order.createdAt))
        &&Array.isArray(order.items)&&order.items.length>0&&order.items.every(item=>
          item&&productPrices.has(item.name)&&Number.isInteger(item.quantity)&&item.quantity>0
          &&Number.isInteger(item.unitAmount)&&item.unitAmount>0));
    }
    function loadCart(){
      const saved=readStoredData(cartStorageKey,isValidCart);
      return new Map(saved?Object.entries(saved):[]);
    }
    function loadOrders(){
      const saved=readStoredData(ordersStorageKey,isValidOrders);
      return saved?saved.map(order=>({...order,status:"checking"})):[];
    }
    const cart=loadCart();
    let orders=loadOrders();
    function formatMoney(amountInMinorUnits){
      return new Intl.NumberFormat("en-PH",{
        style:"currency",
        currency:"PHP",
        minimumFractionDigits:0,
        maximumFractionDigits:2
      }).format(amountInMinorUnits/100);
    }
    function saveCart(){
      try{
        window.localStorage.setItem(cartStorageKey,JSON.stringify(Object.fromEntries(cart)));
        storageMessage.textContent="";
        return true;
      }catch(error){
        storageMessage.textContent="The cart could not be saved in this browser. Checkout is disabled until browser storage is available.";
        return false;
      }
    }
    function saveOrders(){
      try{
        window.localStorage.setItem(ordersStorageKey,JSON.stringify(orders.map(order=>({
          sessionId:order.sessionId,
          createdAt:order.createdAt,
          items:order.items
        }))));
        storageMessage.textContent="";
        return true;
      }catch(error){
        storageMessage.textContent="Order history could not be saved in this browser. Checkout was not started.";
        return false;
      }
    }
    function renderCart(){
      cartItems.replaceChildren();
      let itemCount=0;
      let total=0;
      if(cart.size===0){
        const empty=document.createElement("p");
        empty.className="empty-cart";
        empty.textContent="Your cart is empty.";
        cartItems.appendChild(empty);
      }
      cart.forEach((quantity,name)=>{
        const unitPrice=productPrices.get(name);
        itemCount+=quantity;
        total+=unitPrice*quantity;
        const row=document.createElement("div");
        row.className="cart-line";
        const item=document.createElement("div");
        const title=document.createElement("strong");
        title.textContent=name;
        const note=document.createElement("small");
        note.textContent=formatMoney(unitPrice*100)+" each";
        item.append(title,note);
        const controls=document.createElement("div");
        const decrease=document.createElement("button");
        decrease.type="button";
        decrease.textContent="−";
        decrease.setAttribute("aria-label","Remove one "+name);
        decrease.addEventListener("click",()=>{
          const current=cart.get(name);
          if(current<=1) cart.delete(name);
          else cart.set(name,current-1);
          saveCart();
          renderCart();
        });
        const amount=document.createElement("span");
        amount.textContent=" "+quantity+" ";
        const increase=document.createElement("button");
        increase.type="button";
        increase.textContent="+";
        increase.setAttribute("aria-label","Add one "+name);
        increase.disabled=quantity>=99;
        increase.addEventListener("click",()=>{
          if(cart.get(name)>=99){
            checkoutMessage.textContent="You can add up to 99 of each item.";
            return;
          }
          cart.set(name,cart.get(name)+1);
          saveCart();
          renderCart();
        });
        const linePrice=document.createElement("span");
        linePrice.className="cart-line-price";
        linePrice.textContent=formatMoney(unitPrice*quantity*100);
        controls.append(decrease,amount,increase,linePrice);
        row.append(item,controls);
        cartItems.appendChild(row);
      });
      cartSubtotal.textContent=formatMoney(total*100);
      cartCount.textContent=String(itemCount);
    }
    function renderOrderHistory(){
      orderHistoryItems.replaceChildren();
      if(orders.length===0){
        const empty=document.createElement("p");
        empty.className="empty-cart";
        empty.textContent="No orders saved on this browser yet.";
        orderHistoryItems.appendChild(empty);
        return;
      }
      const list=document.createElement("div");
      list.className="order-history-list";
      orders.forEach(order=>{
        const entry=document.createElement("article");
        entry.className="order-history-entry";
        const header=document.createElement("header");
        const orderLabel=document.createElement("strong");
        orderLabel.textContent="Order · "+order.sessionId.slice(-8);
        const status=document.createElement("span");
        status.className="order-status";
        status.textContent={
          checking:"Checking payment…",
          paid:"Paid",
          unpaid:"Not paid",
          unverified:"Unable to verify"
        }[order.status]||"Pending verification";
        header.append(orderLabel,status);
        const date=document.createElement("p");
        date.textContent=new Date(order.createdAt).toLocaleString();
        const contents=document.createElement("p");
        contents.textContent=order.items.map(item=>item.name+" × "+item.quantity).join(", ");
        const total=document.createElement("p");
        total.textContent="Items total: "+formatMoney(order.items.reduce(
          (sum,item)=>sum+item.unitAmount*item.quantity,0
        ));
        entry.append(header,date,contents,total);
        list.appendChild(entry);
      });
      orderHistoryItems.appendChild(list);
    }
    async function verifyOrder(order){
      const response=await fetch("/api/checkout-sessions/"+encodeURIComponent(order.sessionId));
      const result=await response.json();
      if(!response.ok) throw new Error(result.error||"Unable to verify this order.");
      order.status=result.paymentStatus==="paid"?"paid":"unpaid";
      return result;
    }
    async function refreshOrderHistory(){
      renderOrderHistory();
      await Promise.all(orders.map(async order=>{
        try{
          await verifyOrder(order);
        }catch(error){
          order.status="unverified";
        }
      }));
      renderOrderHistory();
    }
    function openCart(){
      cartModal.classList.add("open");
      cartModal.setAttribute("aria-hidden","false");
    }
    function closeCart(){
      cartModal.classList.remove("open");
      cartModal.setAttribute("aria-hidden","true");
    }
    function addToCart(name){
      if((cart.get(name)||0)>=99){
        checkoutMessage.textContent="You can add up to 99 of each item.";
        openCart();
        return;
      }
      cart.set(name,(cart.get(name)||0)+1);
      saveCart();
      renderCart();
    }
    cards.forEach(card=>{
      const button=card.querySelector("[data-inquire]");
      button.className="add-to-cart";
      button.textContent="Add to cart";
      button.setAttribute("aria-label","Add "+button.dataset.inquire+" to cart");
      button.addEventListener("click",()=>{
        const name=button.dataset.inquire;
        addToCart(name);
        button.textContent="Added";
        setTimeout(()=>{button.textContent="Add to cart"},900);
      });
    });
    renderCart();
    renderOrderHistory();
    refreshOrderHistory();
    document.querySelector("#cart-open").addEventListener("click",openCart);
    document.querySelector("#orders-open").addEventListener("click",event=>{
      event.preventDefault();
      openCart();
      orderHistory.scrollIntoView({behavior:"smooth",block:"start"});
    });
    document.querySelector("#cart-close").addEventListener("click",closeCart);
    cartModal.addEventListener("click",event=>{if(event.target===cartModal) closeCart()});
    document.addEventListener("keydown",event=>{if(event.key==="Escape") closeCart()});
    document.querySelector("#checkout-form").addEventListener("submit",async event=>{
      event.preventDefault();
      if(cart.size===0){
        checkoutMessage.textContent="Add at least one item before checkout.";
        return;
      }
      const submitButton=event.currentTarget.querySelector('button[type="submit"]');
      submitButton.disabled=true;
      checkoutMessage.textContent="Connecting to secure checkout…";
      try{
        if(!saveCart()){
          throw new Error("The cart could not be saved in this browser, so checkout was not started.");
        }
        const response=await fetch("/api/checkout-sessions",{
          method:"POST",
          headers:{"Content-Type":"application/json"},
          body:JSON.stringify({items:[...cart].map(([name,quantity])=>({name,quantity}))})
        });
        const result=await response.json();
        if(!response.ok) throw new Error(result.error||"Unable to start checkout.");
        if(typeof result.sessionId!=="string"||!/^cs_test_[A-Za-z0-9]+$/.test(result.sessionId)
          ||!Array.isArray(result.items)||!result.items.length){
          throw new Error("The payment provider returned an invalid order reference.");
        }
        const checkoutUrl=new URL(result.checkoutUrl);
        if(checkoutUrl.protocol!=="https:"||checkoutUrl.hostname!=="checkout.stripe.com"){
          throw new Error("The payment provider returned an invalid checkout address.");
        }
        const order={
          sessionId:result.sessionId,
          createdAt:new Date().toISOString(),
          items:result.items,
          status:"checking"
        };
        if(!isValidOrders([order])){
          throw new Error("The payment provider returned invalid order details.");
        }
        const previousOrders=orders;
        orders=[order,...orders.filter(saved=>saved.sessionId!==order.sessionId)].slice(0,maximumSavedOrders);
        if(!saveOrders()){
          orders=previousOrders;
          throw new Error("Order history could not be saved, so checkout was not started.");
        }
        renderOrderHistory();
        checkoutMessage.textContent="Redirecting to Stripe Checkout…";
        window.location.assign(checkoutUrl.href);
      }catch(error){
        checkoutMessage.textContent=error instanceof Error
          ? error.message
          : "Unable to connect to secure checkout. Please try again.";
        submitButton.disabled=false;
      }
    });
    document.querySelector("#newsletter-form").addEventListener("submit",event=>{
      event.preventDefault();
      const email=new FormData(event.currentTarget).get("email");
      const subject=encodeURIComponent("Pamana newsletter signup");
      const body=encodeURIComponent("Please add this email to the Pamana mailing list: "+email);
      document.querySelector("#signup-message").textContent="Opening your email app to confirm your signup request.";
      window.location.href="mailto:renzodagpin12@gmail.com?subject="+subject+"&body="+body;
    });

    document.querySelectorAll(".faq-item button").forEach(button=>{
      button.addEventListener("click",()=>{
        const item=button.parentElement;
        item.classList.toggle("open");
      });
    });
    document.querySelector("#year").textContent=new Date().getFullYear();

    const checkoutStatus=new URLSearchParams(window.location.search);
    const paymentReturnMessage=document.querySelector("#payment-return-message");
    if(checkoutStatus.get("checkout")==="stripe-success"){
      const sessionId=checkoutStatus.get("session_id");
      paymentReturnMessage.textContent="Verifying your Stripe payment…";
      paymentReturnMessage.hidden=false;
      if(!sessionId){
        paymentReturnMessage.textContent="Stripe returned without a checkout reference. Contact us to confirm your payment.";
      }else{
        const order=orders.find(saved=>saved.sessionId===sessionId)||{sessionId,status:"checking"};
        verifyOrder(order).then(result=>{
          if(result.paymentStatus==="paid"){
            cart.clear();
            saveCart();
            renderCart();
            paymentReturnMessage.textContent="Stripe confirmed this sandbox payment. This browser saved the order; fulfillment is not automated.";
          }else{
            paymentReturnMessage.textContent="Stripe has not confirmed payment yet. Please contact us before trying again.";
          }
          renderOrderHistory();
        }).catch(error=>{
          order.status="unverified";
          renderOrderHistory();
          paymentReturnMessage.textContent=error instanceof Error
            ? error.message
            : "Unable to verify Stripe payment. Please contact us.";
        });
      }
    }else if(checkoutStatus.get("checkout")==="stripe-cancelled"){
      paymentReturnMessage.textContent="Stripe Checkout was cancelled or not completed.";
      paymentReturnMessage.hidden=false;
    }

    const sequence = ["h", "e", "s", "o", "y", "a", "m"];
let position = 0;
let resetTimer;

document.addEventListener("keydown", (event) => {
  const typing = event.target instanceof HTMLElement &&
    (event.target.isContentEditable || ["INPUT", "TEXTAREA", "SELECT"].includes(event.target.tagName));
  if (typing) return;

  const key = event.key.toLowerCase();
  position = key === sequence[position] ? position + 1 : (key === sequence[0] ? 1 : 0);
  clearTimeout(resetTimer);

  if (position === sequence.length) {
    position = 0;
    window.location.href = "rickroll.html";
  } else {
    resetTimer = setTimeout(() => { position = 0; }, 1000);
  }
});
