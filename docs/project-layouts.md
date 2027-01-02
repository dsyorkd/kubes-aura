# Making your own layout for a project

On a project's page, **Where could it run?** lists the ready-made layouts. Projects that are built from parts you can add one at a time (Web server + database, and the version with a load balancer) also have **Make your own**.

1. Pick the ready-made layout closest to what you want, then choose **Make your own**. It starts as a copy.
2. Use the plus and minus buttons to add or remove web servers, databases or a load balancer (a database up to two, a load balancer at most one, web servers up to four). The diagram redraws as you go, and **Back to ...** returns to the layout you started from.
3. Choose where to run it. The fit checks below say which of your nodes can host each part and why, exactly as for the ready-made layouts.
4. The page only offers what the build can make: one or two databases (two means a primary and a replica), at least one web server, and at most one load balancer. The same rules apply on separate nodes and on a cluster.
5. Place the parts by dragging. When you run a project on separate nodes, a board shows every node and each part sitting on the node it is placed on. A dashed part was placed for you; drag it onto another node to pin it there, or onto **No node yet** to let the page choose again. The list below the board does the same with a menu for each part, for the keyboard. The fit checks and the build follow what the board shows. (On a Kubernetes cluster the cluster decides where parts run, so there is no board there.)
6. Build it. Your layout goes through the same build as the ready-made ones, and the build says in plain words when a combination cannot be built yet (for example two load balancers, or no web server).

Nothing is saved: a layout you make lasts until you leave the page. Projects with their own guided build (Pi-hole, the file server, Kubernetes) and the monitoring project keep their fixed layouts.
