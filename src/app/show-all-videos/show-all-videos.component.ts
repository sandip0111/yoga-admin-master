import { Component, OnInit } from "@angular/core";
import { ServiceService } from "src/app/services/service.service";
import { forkJoin, of } from "rxjs";
import { catchError, map } from "rxjs/operators";

@Component({
  standalone: false,
  selector: "app-show-all-videos",
  templateUrl: "./show-all-videos.component.html",
  styleUrls: ["./show-all-videos.component.scss"],
})
export class ShowAllVideosComponent implements OnInit {
  isLoading = false;
  allVideos: any[] = [];
  filteredVideos: any[] = [];
  courseList: any[] = [];

  // Filter properties
  selectedCourseId: string = "";
  searchQuery: string = "";

  // Sort properties
  isSortDescending: boolean = true;

  // Pagination property
  p: number = 1;

  // Selected video for modal playback
  selectedVideo: any = null;

  constructor(private service: ServiceService) {}

  ngOnInit(): void {
    this.loadAllData();
  }

  loadAllData(): void {
    this.isLoading = true;
    this.service.getAllCourseV2().subscribe({
      next: (res: any) => {
        this.courseList = res.data || [];
        const requests = this.courseList.map((course) =>
          this.service.getCourseVideoV2({ courseId: course._id }).pipe(
            map((videos: any) => {
              if (Array.isArray(videos)) {
                return videos.map((vid) => {
                  let createdDate = vid.created || vid.createdAt;
                  if (!createdDate && vid._id && typeof vid._id === 'string' && vid._id.length === 24) {
                    const hexTimestamp = vid._id.substring(0, 8);
                    const seconds = parseInt(hexTimestamp, 16);
                    if (!isNaN(seconds)) {
                      createdDate = new Date(seconds * 1000).toISOString();
                    }
                  }
                  return {
                    ...vid,
                    created: createdDate,
                    courseName: course.coursetitle,
                    courseId: course._id,
                    lastSavedSortBy: vid.sortBy,
                  };
                });
              }
              return [];
            }),
            catchError((err) => {
              console.error(`Error loading videos for course ${course._id}:`, err);
              return of([]);
            })
          )
        );

        if (requests.length === 0) {
          this.allVideos = [];
          this.filteredVideos = [];
          this.isLoading = false;
          return;
        }

        forkJoin(requests).subscribe({
          next: (results: any[]) => {
            // Flatten video lists from all courses
            this.allVideos = results.reduce((acc, val) => acc.concat(val), []);
            // Sort videos descending by sort number (highest first)
            this.sortAllVideos();
            this.applyFilters();
            this.isLoading = false;
          },
          error: (err) => {
            console.error("Error combined loading:", err);
            this.isLoading = false;
          },
        });
      },
      error: (err) => {
        console.error("Error loading courses:", err);
        this.isLoading = false;
      },
    });
  }

  sortAllVideos(): void {
    this.allVideos.sort((a, b) => {
      const sortValA = a.sortBy !== undefined && a.sortBy !== null && a.sortBy !== '' ? a.sortBy : a.order;
      const sortValB = b.sortBy !== undefined && b.sortBy !== null && b.sortBy !== '' ? b.sortBy : b.order;

      const numA = (sortValA !== undefined && sortValA !== null && sortValA !== '' && !isNaN(Number(sortValA)))
        ? Number(sortValA)
        : null;
      const numB = (sortValB !== undefined && sortValB !== null && sortValB !== '' && !isNaN(Number(sortValB)))
        ? Number(sortValB)
        : null;

      if (numA !== null && numB !== null) {
        if (numA !== numB) {
          return this.isSortDescending ? numB - numA : numA - numB;
        }
      } else if (numA !== null && numB === null) {
        return -1;
      } else if (numA === null && numB !== null) {
        return 1;
      } else if (sortValA && sortValB) {
        const strComp = String(sortValA).localeCompare(String(sortValB), undefined, { numeric: true });
        if (strComp !== 0) {
          return this.isSortDescending ? -strComp : strComp;
        }
      }

      // Fallback: created date descending
      const timeA = a.created ? new Date(a.created).getTime() : 0;
      const timeB = b.created ? new Date(b.created).getTime() : 0;
      return timeB - timeA;
    });
  }

  toggleSortOrder(): void {
    this.isSortDescending = !this.isSortDescending;
    this.sortAllVideos();
    this.applyFilters();
  }

  updateSortNumber(vid: any): void {
    if (vid.isUpdatingSort) return;

    // Avoid redundant update if unchanged
    if (vid.lastSavedSortBy !== undefined && String(vid.lastSavedSortBy) === String(vid.sortBy ?? '')) {
      return;
    }

    const videoId = vid._id || vid.id || vid.updateId;
    if (!videoId) {
      alert("Video ID not found.");
      return;
    }

    vid.isUpdatingSort = true;
    vid.sortSaved = false;

    const sortValue = (vid.sortBy !== undefined && vid.sortBy !== null && vid.sortBy !== '')
      ? String(vid.sortBy).trim()
      : '';

    const payload = {
      _id: videoId,
      sortBy: sortValue,
    };

    this.service.createVideo(payload).subscribe({
      next: (res: any) => {
        vid.isUpdatingSort = false;
        if (res && res.status === 'ok') {
          vid.sortBy = sortValue;
          vid.lastSavedSortBy = sortValue;
          vid.sortSaved = true;

          setTimeout(() => {
            vid.sortSaved = false;
            this.sortAllVideos();
            this.applyFilters();
          }, 800);
        } else {
          alert(res?.msg || "Failed to update sort number");
        }
      },
      error: (err) => {
        vid.isUpdatingSort = false;
        console.error("Error updating sort number:", err);
        alert("Failed to update sort number. Please try again.");
      },
    });
  }

  applyFilters(): void {
    let filtered = [...this.allVideos];

    // Filter by Course
    if (this.selectedCourseId) {
      filtered = filtered.filter(
        (vid) => vid.courseId === this.selectedCourseId
      );
    }

    // Filter by Title
    if (this.searchQuery && this.searchQuery.trim()) {
      const query = this.searchQuery.toLowerCase().trim();
      filtered = filtered.filter(
        (vid) =>
          (vid.title && vid.title.toLowerCase().includes(query)) ||
          (vid.courseName && vid.courseName.toLowerCase().includes(query))
      );
    }

    this.filteredVideos = filtered;
    this.p = 1; // Reset to page 1 on filter
  }

  onCourseFilterChange(event: any): void {
    this.selectedCourseId = event.target.value;
    this.applyFilters();
  }

  onSearchChange(event: any): void {
    this.searchQuery = event.target.value;
    this.applyFilters();
  }

  playVideo(video: any): void {
    this.selectedVideo = video;
  }

  closeModal(): void {
    this.selectedVideo = null;
  }

  deleteVideo(video: any): void {
    if (confirm(`Are you sure you want to delete "${video.title || 'this video'}"?`)) {
      this.isLoading = true;
      this.service.deleteVideo({ _id: video.id }).subscribe({
        next: (res: any) => {
          this.isLoading = false;
          if (res.status === 'ok') {
            alert(res.msg || "Video deleted successfully");
            // Remove locally instead of reloading, so page, filters and scroll position are kept
            this.allVideos = this.allVideos.filter((v) => v !== video);
            const currentPage = this.p;
            this.applyFilters();
            const lastPage = Math.max(1, Math.ceil(this.filteredVideos.length / 10));
            this.p = Math.min(currentPage, lastPage);
          } else {
            alert(res.msg || "Failed to delete video");
          }
        },
        error: (err) => {
          this.isLoading = false;
          console.error("Error deleting video:", err);
          alert("Failed to delete video. Please try again.");
        }
      });
    }
  }

  onTableDataChange(event: any): void {
    this.p = event;
    window.scrollTo({
      top: 0,
      behavior: "smooth",
    });
  }
}
